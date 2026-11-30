"""Validate five-minute corridor observations and score a frozen holdout."""
import argparse
import csv
from datetime import datetime, timedelta, timezone
import json
from pathlib import Path
from statistics import mean
from zoneinfo import ZoneInfo, ZoneInfoNotFoundError


WINDOW = timedelta(minutes=5)
FIELDS = {'start', 'end', 'timezone', 'node', 'inEdge', 'outEdge', 'countVeh', 'queueEndVeh', 'source', 'quality'}


def parse_timestamp(value, zone=None):
    time = datetime.fromisoformat(value)
    if zone:
        try:
            tz = ZoneInfo(zone)
        except ZoneInfoNotFoundError:
            if zone != 'Asia/Hong_Kong' or time.year < 1990:
                raise ValueError(f'unknown timezone {zone}')
            tz = timezone(timedelta(hours=8))
        local = time.replace(tzinfo=tz)
        if time.tzinfo is not None and local.utcoffset() != time.utcoffset():
            raise ValueError('timestamp offset does not match timezone')
        time = local
    if time.tzinfo is None:
        raise ValueError('timestamp requires a timezone offset')
    return time.astimezone(timezone.utc)


def count(value):
    if value == '':
        return None
    if not value.isascii() or not value.isdecimal():
        raise ValueError('vehicle counts must be nonnegative integers or blank')
    return int(value)


def normalize_observations(rows, network):
    edges = {edge['id']: edge for edge in network['edges']}
    turns = {(turn['incoming'], turn['outgoing']) for turn in network['turns']}
    seen = set()
    normalized = []
    for index, row in enumerate(rows, 2):
        try:
            if not FIELDS <= row.keys() or any(row[key] is None for key in FIELDS):
                raise ValueError('required field missing')
            start, end = (parse_timestamp(row[key], row['timezone']) for key in ('start', 'end'))
            if end - start != WINDOW or start.minute % 5 or start.second or start.microsecond:
                raise ValueError('expected a five-minute aligned window')
            node = int(row['node'])
            incoming, outgoing = row['inEdge'], row['outEdge']
            if (incoming, outgoing) not in turns or edges[incoming]['to'] != node:
                raise ValueError('node or movement is not in the selected network')
            if not row['source'].strip() or row['quality'] not in ('valid', 'missing'):
                raise ValueError('source/quality is invalid')
            key = (start, node, incoming, outgoing, row['source'])
            if key in seen:
                raise ValueError('duplicate window, movement and source')
            seen.add(key)
            vehicles, queue = count(row['countVeh']), count(row['queueEndVeh'])
            if row['quality'] == 'missing' and (vehicles is not None or queue is not None):
                raise ValueError('missing rows must leave measurements blank')
            normalized.append({**row, 'start': start, 'end': end, 'node': node, 'countVeh': vehicles, 'queueEndVeh': queue})
        except (KeyError, TypeError, ValueError) as error:
            raise ValueError(f'observations.csv row {index}: {error}') from error
    if not normalized:
        raise ValueError('observations.csv has no rows')
    return sorted(normalized, key=lambda row: (row['start'], row['node'], row['inEdge'], row['outEdge']))


def build_report(rows, validation_start, validation_end, predictions=None):
    if len({row['source'] for row in rows}) != 1 or (predictions and len({row['source'] for row in predictions}) != 1):
        raise ValueError('provide a single observation source and a single prediction source per comparison')
    start, end = map(parse_timestamp, (validation_start, validation_end))
    expected = (end - start) / WINDOW
    if expected < 1 or not expected.is_integer() or start.minute % 5 or start.second or start.microsecond:
        raise ValueError('validation interval must contain whole five-minute windows')
    turns = {}
    for row in rows:
        key = (row['node'], row['inEdge'], row['outEdge'])
        turns.setdefault(key, []).append(row)
    flow_predictions = {(p['start'], p['node'], p['inEdge'], p['outEdge']): p['countVeh'] for p in predictions or []}
    queue_predictions = approach_queues(predictions or [], 'predictions.csv')
    queue_rows = approach_queues(rows, 'observations.csv')
    report = {}
    approach_calibration = {}
    for key, group in turns.items():
        calibration = [row['countVeh'] for row in group if row['end'] <= start and row['countVeh'] is not None]
        validation = {row['start']: row['countVeh'] for row in group if start <= row['start'] < end and row['countVeh'] is not None}
        errors = paired_errors(validation, calibration, lambda time: flow_predictions.get((time, *key)))
        if calibration:
            approach_calibration[key[:2]] = approach_calibration.get(key[:2], 0) + mean(calibration)
        report['/'.join(map(str, key))] = {'calibrationMean': mean(calibration) if calibration else None,
                                           'validWindows': len(validation), 'coverage': len(validation) / expected, **errors}
    approach_report = {}
    for key in sorted({turn[:2] for turn in turns}):
        by_window = queue_rows.get(key, {})
        calibration = [count for time, count in by_window.items() if time < start]
        validation = {time: count for time, count in by_window.items() if start <= time < end}
        approach_report['/'.join(map(str, key))] = {'validWindows': len(validation), 'coverage': len(validation) / expected,
            **paired_errors(validation, calibration, lambda time: queue_predictions.get(key, {}).get(time))}
    for key, values in report.items():
        node, incoming, _ = key.split('/')
        total = approach_calibration.get((int(node), incoming), 0)
        values['calibratedTurnShare'] = values['calibrationMean'] / total if total and values['calibrationMean'] is not None else None
    scored = [*report.values(), *approach_report.values()]
    quality_gate = bool(approach_report) and all(item['validWindows'] >= 12 and item['coverage'] >= .9 for item in scored)
    compared = all(item['pairedMae'] is not None and item['pairedWindows'] == item['validWindows'] for item in scored)
    benefit = quality_gate and compared and all(item['pairedMae'] <= item['baselineMae'] for item in scored) and any(
        item['pairedMae'] < item['baselineMae'] for item in scored)
    return {'sourceKind': 'synthetic' if all(row['source'] == 'synthetic' for row in rows) else 'field-supplied',
            'mappedRows': len(rows), 'validationWindows': int(expected), 'qualityGate': quality_gate,
            'fullComparison': compared, 'calibrationBenefit': benefit, 'turns': report, 'approaches': approach_report}


def approach_queues(rows, filename):
    approaches = {}
    for row in rows:
        if row['queueEndVeh'] is None:
            continue
        by_window = approaches.setdefault((row['node'], row['inEdge']), {})
        old = by_window.setdefault(row['start'], row['queueEndVeh'])
        if old != row['queueEndVeh']:
            raise ValueError(f'{filename}: conflicting queue counts for the same incoming road and window')
    return approaches


def paired_errors(observed, calibration, prediction):
    pairs = [(value, prediction(time)) for time, value in observed.items()]
    pairs = [(value, predicted) for value, predicted in pairs if predicted is not None]
    return {'pairedWindows': len(pairs),
            'baselineMae': mean(abs(value - mean(calibration)) for value, _ in pairs) if pairs and calibration else None,
            'pairedMae': mean(abs(value - predicted) for value, predicted in pairs) if pairs and calibration else None}


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--network', type=Path, required=True)
    parser.add_argument('--observations', type=Path, required=True)
    parser.add_argument('--predictions', type=Path)
    parser.add_argument('--validation-start', required=True)
    parser.add_argument('--validation-end', required=True)
    parser.add_argument('--output', type=Path, required=True)
    args = parser.parse_args()
    network = json.loads(args.network.read_text(encoding='utf-8'))

    def load(path):
        with path.open(encoding='utf-8-sig', newline='') as file:
            return normalize_observations(csv.DictReader(file), network)

    report = build_report(load(args.observations), args.validation_start, args.validation_end,
                          load(args.predictions) if args.predictions else None)
    with args.output.open('x', encoding='utf-8') as file:
        json.dump(report, file, ensure_ascii=False, indent=2)
        file.write('\n')


if __name__ == '__main__':
    main()

import {useEffect, useRef} from 'react';
import {LineChart, type LineSeriesOption} from 'echarts/charts';
import {GridComponent, TooltipComponent, type GridComponentOption, type TooltipComponentOption} from 'echarts/components';
import {init, use, graphic, type ComposeOption, type ECharts} from 'echarts/core';
import {CanvasRenderer} from 'echarts/renderers';
import {dayAtmosphere, dayState} from './dayCycle';
import {useCity} from './store';

use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);
type TrendOption = ComposeOption<LineSeriesOption | GridComponentOption | TooltipComponentOption>;

export default function TrafficTrend() {
  const element = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const sim = useCity(s => s.sim);
  const latest = useCity(s => s.sim.history.at(-1));
  const dayElapsed = useCity(s => s.dayElapsed);
  const daylightMode = useCity(s => s.daylightMode);
  const uiTheme = useCity(s => s.uiTheme);

  useEffect(() => {
    const target = element.current!;
    const current = init(target);
    chart.current = current;
    const observer = new ResizeObserver(() => current.resize());
    observer.observe(target);
    return () => {
      observer.disconnect();
      current.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    const day = dayState(dayElapsed, daylightMode);
    const atm = dayAtmosphere(day.hour);
    const isLight =
      uiTheme === 'light' ||
      (uiTheme === 'auto' &&
        (daylightMode === 'day' || (daylightMode === 'auto' && atm.nightLights <= 0.52 && atm.golden < 0.28)));
    const axisCol = isLight ? '#526b7a' : '#8ea8b8';
    const splitCol = isLight ? 'rgba(20, 48, 68, 0.10)' : 'rgba(148, 226, 213, 0.09)';
    const primaryCol = isLight ? '#0d8a86' : '#38d9c0';

    const option: TrendOption = {
      animation: false,
      grid: {top: 18, bottom: 24, left: 36, right: 38},
      tooltip: {
        trigger: 'axis',
        backgroundColor: isLight ? 'rgba(255, 255, 255, 0.94)' : 'rgba(9, 18, 30, 0.90)',
        borderColor: isLight ? 'rgba(13, 138, 134, 0.35)' : 'rgba(56, 217, 192, 0.32)',
        borderWidth: 1,
        textStyle: {color: isLight ? '#162836' : '#e2f1f5', fontSize: 11},
        axisPointer: {lineStyle: {color: isLight ? 'rgba(14, 165, 233, 0.45)' : 'rgba(88, 180, 255, 0.35)', type: 'dashed'}},
      },
      xAxis: {type: 'category', boundaryGap: false, data: sim.history.map(m => Math.floor(m.time) + 's'), axisLabel: {color: axisCol, fontSize: 10}, axisLine: {lineStyle: {color: splitCol}}},
      yAxis: [
        {type: 'value', axisLabel: {color: axisCol, fontSize: 10}, splitLine: {lineStyle: {color: splitCol, type: 'dashed'}}},
        {type: 'value', min: 0, max: 100, axisLabel: {color: axisCol, fontSize: 10, formatter: '{value}%'}, splitLine: {show: false}},
      ],
      series: [
        {
          name: '在途车辆',
          type: 'line',
          smooth: 0.35,
          data: sim.history.map(m => m.count),
          symbol: 'none',
          lineStyle: {color: primaryCol, width: 2.2},
          areaStyle: {
            color: new graphic.LinearGradient(0, 0, 0, 1, [
              {offset: 0, color: isLight ? 'rgba(13, 138, 134, 0.24)' : 'rgba(56, 217, 192, 0.28)'},
              {offset: 1, color: 'rgba(56, 217, 192, 0.0)'},
            ]),
          },
        },
        {
          name: '低速车辆占比',
          type: 'line',
          smooth: 0.35,
          yAxisIndex: 1,
          data: sim.history.map(m => +m.congestion.toFixed(1)),
          symbol: 'none',
          lineStyle: {color: '#d97706', width: 2},
          areaStyle: {
            color: new graphic.LinearGradient(0, 0, 0, 1, [
              {offset: 0, color: 'rgba(217, 119, 6, 0.16)'},
              {offset: 1, color: 'rgba(217, 119, 6, 0.0)'},
            ]),
          },
        },
      ],
    };
    chart.current?.setOption(option);
  }, [sim, latest, dayElapsed, daylightMode, uiTheme]);

  return <div ref={element} className="chart" role="img" aria-label="在途车辆和低速车辆占比趋势"/>;
}

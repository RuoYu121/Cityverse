import {useEffect, useRef} from 'react';
import {LineChart, type LineSeriesOption} from 'echarts/charts';
import {GridComponent, TooltipComponent, type GridComponentOption, type TooltipComponentOption} from 'echarts/components';
import {init, use, type ComposeOption, type ECharts} from 'echarts/core';
import {CanvasRenderer} from 'echarts/renderers';
import {useCity} from './store';

use([LineChart, GridComponent, TooltipComponent, CanvasRenderer]);
type TrendOption = ComposeOption<LineSeriesOption | GridComponentOption | TooltipComponentOption>;

export default function TrafficTrend() {
  const element = useRef<HTMLDivElement>(null);
  const chart = useRef<ECharts | null>(null);
  const sim = useCity(s => s.sim);
  const latest = useCity(s => s.sim.history.at(-1));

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
    const option: TrendOption = {
      animation: false,
      grid: {top: 15, bottom: 24, left: 32, right: 32},
      tooltip: {trigger: 'axis'},
      xAxis: {type: 'category', data: sim.history.map(m => Math.floor(m.time) + 's'), axisLabel: {color: '#718c9c'}, axisLine: {lineStyle: {color: '#25414e'}}},
      yAxis: [
        {type: 'value', axisLabel: {color: '#718c9c'}, splitLine: {lineStyle: {color: '#1c303d'}}},
        {type: 'value', min: 0, max: 100, axisLabel: {color: '#718c9c', formatter: '{value}%'}, splitLine: {show: false}},
      ],
      series: [
        {name: '在途车辆', type: 'line', data: sim.history.map(m => m.count), symbol: 'none', lineStyle: {color: '#72e5c2', width: 2}, areaStyle: {color: '#72e5c2', opacity: .06}},
        {name: '低速车辆占比', type: 'line', yAxisIndex: 1, data: sim.history.map(m => +m.congestion.toFixed(1)), symbol: 'none', lineStyle: {color: '#e9b671', width: 2}},
      ],
    };
    chart.current?.setOption(option);
  }, [sim, latest]);

  return <div ref={element} className="chart" role="img" aria-label="在途车辆和低速车辆占比趋势"/>;
}

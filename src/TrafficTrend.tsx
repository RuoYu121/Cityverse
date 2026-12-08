import {useEffect, useRef} from 'react';
import {LineChart, type LineSeriesOption} from 'echarts/charts';
import {GridComponent, TooltipComponent, type GridComponentOption, type TooltipComponentOption} from 'echarts/components';
import {init, use, graphic, type ComposeOption, type ECharts} from 'echarts/core';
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
      grid: {top: 18, bottom: 24, left: 36, right: 38},
      tooltip: {
        trigger: 'axis',
        backgroundColor: 'rgba(9, 18, 30, 0.88)',
        borderColor: 'rgba(56, 217, 192, 0.32)',
        borderWidth: 1,
        textStyle: {color: '#e2f1f5', fontSize: 11},
        axisPointer: {lineStyle: {color: 'rgba(88, 180, 255, 0.35)', type: 'dashed'}},
      },
      xAxis: {type: 'category', boundaryGap: false, data: sim.history.map(m => Math.floor(m.time) + 's'), axisLabel: {color: '#7c99ab', fontSize: 10}, axisLine: {lineStyle: {color: 'rgba(148, 226, 213, 0.16)'}}},
      yAxis: [
        {type: 'value', axisLabel: {color: '#7c99ab', fontSize: 10}, splitLine: {lineStyle: {color: 'rgba(148, 226, 213, 0.08)', type: 'dashed'}}},
        {type: 'value', min: 0, max: 100, axisLabel: {color: '#7c99ab', fontSize: 10, formatter: '{value}%'}, splitLine: {show: false}},
      ],
      series: [
        {
          name: '在途车辆',
          type: 'line',
          smooth: 0.35,
          data: sim.history.map(m => m.count),
          symbol: 'none',
          lineStyle: {color: '#38d9c0', width: 2.2, shadowColor: 'rgba(56, 217, 192, 0.45)', shadowBlur: 8},
          areaStyle: {
            color: new graphic.LinearGradient(0, 0, 0, 1, [
              {offset: 0, color: 'rgba(56, 217, 192, 0.28)'},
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
          lineStyle: {color: '#f59e0b', width: 2, shadowColor: 'rgba(245, 158, 11, 0.35)', shadowBlur: 6},
          areaStyle: {
            color: new graphic.LinearGradient(0, 0, 0, 1, [
              {offset: 0, color: 'rgba(245, 158, 11, 0.16)'},
              {offset: 1, color: 'rgba(245, 158, 11, 0.0)'},
            ]),
          },
        },
      ],
    };
    chart.current?.setOption(option);
  }, [sim, latest]);

  return <div ref={element} className="chart" role="img" aria-label="在途车辆和低速车辆占比趋势"/>;
}

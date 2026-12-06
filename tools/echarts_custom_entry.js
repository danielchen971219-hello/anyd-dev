/**
 * AnyD for GfK · ECharts 5 按需构建入口清单（用于有 Node/esbuild 环境时将 echarts.min.js 从 ~1,010 KB 压缩至 ~450 KB）
 *
 * 复现命令（需安装 echarts + esbuild）：
 *   npx esbuild tools/echarts_custom_entry.js \
 *     --bundle --minify --format=iife --global-name=echarts \
 *     --outfile=src/vendor/echarts.min.js
 *
 * 已根据 src/core/chart.js 与 src/app/10-overview.js 实测核对全部图表与组件引用。
 */
import * as echarts from 'echarts/core';
import {
  BarChart,
  LineChart,
  ScatterChart,
  PieChart,
  TreemapChart,
  HeatmapChart,
  CustomChart,
  MapChart,
} from 'echarts/charts';
import {
  GeoComponent,
  GridComponent,
  PolarComponent,
  TooltipComponent,
  LegendComponent,
  LegendScrollComponent,
  VisualMapComponent,
  GraphicComponent,
  MarkLineComponent,
  MarkPointComponent,
} from 'echarts/components';
import { CanvasRenderer } from 'echarts/renderers';

echarts.use([
  BarChart,
  LineChart,
  ScatterChart,
  PieChart,
  TreemapChart,
  HeatmapChart,
  CustomChart,
  MapChart,
  GeoComponent,
  GridComponent,
  PolarComponent,
  TooltipComponent,
  LegendComponent,
  LegendScrollComponent,
  VisualMapComponent,
  GraphicComponent,
  MarkLineComponent,
  MarkPointComponent,
  CanvasRenderer,
]);

export * from 'echarts/core';
export default echarts;

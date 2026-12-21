export function getChartTheme(isDark: boolean) {
  return {
    gridStroke: isDark ? 'rgba(255, 255, 255, 0.1)' : 'rgba(17, 17, 17, 0.08)',
    axisStroke: isDark ? '#A3A3A3' : '#737373',
    tickFill: isDark ? '#D4D4D4' : '#525252',
    tooltipBg: isDark ? '#0B0B0B' : '#FFFFFF',
    tooltipBorder: isDark ? 'rgba(212, 175, 55, 0.35)' : '#E7DEC3',
    tooltipText: isDark ? '#FFFFFF' : '#111111',
    incomeColor: '#D4AF37',
    expenseColor: isDark ? '#525252' : '#111111',
    savingsColor: isDark ? '#FFFFFF' : '#96771B',
    balanceColor: isDark ? '#F3D675' : '#A68523',
    warningColor: '#D4AF37',
  };
}

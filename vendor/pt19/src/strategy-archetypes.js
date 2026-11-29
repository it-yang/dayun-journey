'use strict';

const STRATEGIES = Object.freeze([
  { id: 'balanced', label: '均衡发展', engineStyle: 0, description: '兼顾线路、服务、现金与投资，避免单一指标极端化。' },
  { id: 'cost-leadership', label: '成本领先', engineStyle: 1, description: '控制服务与营销投入，重视成本和价格竞争。' },
  { id: 'service-differentiation', label: '服务差异', engineStyle: 2, description: '以服务、品牌和客户体验争取更高质量需求。' },
  { id: 'scale-expansion', label: '规模扩张', engineStyle: 3, description: '优先扩大运力和网络，承担更高资本与现金压力。' },
  { id: 'innovation', label: '创新转型', engineStyle: 4, description: '提高AI、数字化及新业务投入，争取长期能力收益。' },
  { id: 'focused', label: '聚焦经营', engineStyle: 5, description: '聚焦单位贡献较好的线路与业务，减少低效分散。' },
  { id: 'asset-light', label: '轻资产经营', engineStyle: 6, description: '控制购车和资本支出，优先保持现金安全。' },
  { id: 'adaptive-ai', label: '自适应AI', adaptive: true, description: '只依据本企业历史经营反馈，在稳健、聚焦、服务和轻资产策略间切换。' }
]);

const BY_ID = Object.freeze(Object.fromEntries(STRATEGIES.map(x => [x.id, x])));

function chooseAdaptiveStyle(team, state) {
  const ownHistory = (state.history || []).map(h => h.rows?.find(r => r.id === team.id)).filter(Boolean);
  const last = ownHistory.at(-1);
  if (!last) return { engineStyle: 0, reason: '首年采用均衡策略，尚无自身经营反馈' };
  const cashFloor = Math.max(1800, Number(last.opex || 0) * 0.25);
  if (last.profit < 0 || last.cash < cashFloor || last.equity <= 0) {
    return { engineStyle: 6, reason: '本企业利润、现金或权益承压，转向轻资产与现金防守' };
  }
  const fast = last.fastBus;
  if (fast && fast.allocatedBuses > 0 && fast.contribution > 0 && fast.load >= 65) {
    return { engineStyle: 5, reason: '本企业快巴贡献为正且客座率较高，聚焦已验证业务' };
  }
  const routeLoads = (last.routeDetails || []).filter(r => r.capacity > 0).map(r => r.load || 0);
  const avgLoad = routeLoads.length ? routeLoads.reduce((a, b) => a + b, 0) / routeLoads.length : 0;
  if (avgLoad >= 72 && last.cash >= cashFloor * 1.5) {
    return { engineStyle: 2, reason: '本企业运力利用较高且现金有缓冲，转向服务差异化' };
  }
  return { engineStyle: 0, reason: '未触发防守或聚焦条件，维持均衡策略' };
}

module.exports = { STRATEGIES, BY_ID, chooseAdaptiveStyle };

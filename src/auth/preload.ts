/** Match the tab modules so changing tabs does not start another JavaScript download. */
export async function preloadTerminalModules() {
  await Promise.all([
    import("../App"),
    import("../shell/MapFrame"),
    import("../relations/RelationsMap"),
    import("../congress/FloorMap"),
    import("../markets/CalendarBoard"),
    import("../markets/MarketStage"),
    import("../congress/MemberTimeline"),
    import("../news/NewsBoard"),
    import("../congress/TodayBoard"),
    import("../contracts/ContractsBoard"),
    import("../research/ResearchBoard"),
    import("../backtest/BacktestBoard"),
    import("../markets/CandleChart"),
    import("../markets/QuoteBoard"),
    import("../markets/PositionsBoard"),
    import("../markets/FxBoard"),
    import("../markets/CryptoBoard"),
    import("../congress/LeadersBoard"),
    import("../agent/AskSheet"),
  ]);
}

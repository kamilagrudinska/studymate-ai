// Ilgiausias DI žingsnių laukimas, kurį naudotojui pažadame sąsajoje.
// Turi sutapti su serverio AI_TOTAL_BUDGET_MS (server/src/config.ts): per šį laiką
// serveris baigia visus bandymus, pakartojimus ir laukimus ir grąžina žingsnius arba klaidą.
// Atitikimą tikrina server/test/config.test.ts.
export const AI_MAX_WAIT_SECONDS = 240;

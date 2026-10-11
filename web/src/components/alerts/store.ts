// Game Alerts runtime (see state.ts, ledger.ts, log-reader.ts, sound.ts): the public API of the store.
import { resetLedger } from './ledger';
import { resetLogReader } from './log-reader';
import { resetState } from './state';

export { DELETED, getAlertsState, updateSettings, useAlerts } from './state';
export type { AlertsState, FeedItem, ImportReport, Payee, Settings } from './state';
export { playAlert, primeAudio } from './sound';
export {
  assignWithdrawal, copyGive, deleteLedger, deleteMark, editLedger, markPayee, matchMember, memberOf, ownerOfRecord, owedTo,
  requestPayoutReRead, resetRound, selectPayee, sendMark, syncPayoutRound, unpaidOnClose, withdrawalKeys,
} from './ledger';
export {
  adjustSits, canWatchFiles, closeReport, flushLines, loadGangNames, loadMySits, loadRules, openReport, pickConsoleLog, queueLines,
  replayHistory, rereadConsoleLog, resetMySits, setMyGameName, stopWatching, stripTags,
} from './log-reader';

/** Test helper: back to a clean, disconnected state. */
export function resetForTests() {
  resetLedger();
  resetLogReader();
  resetState();
}

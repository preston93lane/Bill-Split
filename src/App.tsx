import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { Icon, Modal } from "./components/common";
import { LivePanel } from "./components/LivePanel";
import { VenmoSheet } from "./components/VenmoSheet";
import { PhotoViewer } from "./components/PhotoViewer";
import { ResultsStep } from "./components/ResultsStep";
import { ReviewStep } from "./components/ReviewStep";
import { ScanStep } from "./components/ScanStep";
import { SplitStep } from "./components/SplitStep";
import { inviteText } from "./lib/invite";
import { setCurrency } from "./lib/money";
import { shareOrCopy, tabLink } from "./lib/tabApi";
import type { Step } from "./lib/types";
import {
  archiveState,
  loadHistory,
  loadMyVenmo,
  loadSavedPhoto,
  loadSavedState,
  reducer,
  removeFromHistory,
  saveMyVenmo,
  savePhoto,
  saveState,
  type SavedBill,
} from "./state";
import { useHostSync } from "./useHostSync";

const STEPS: { step: Step; title: string; back: Step | null }[] = [
  { step: "scan", title: "", back: null },
  { step: "review", title: "Check the receipt", back: "scan" },
  { step: "split", title: "Who had what?", back: "review" },
  { step: "results", title: "Who owes what", back: "split" },
];

export function App({ openTabId }: { openTabId?: string } = {}) {
  const [state, dispatch] = useReducer(reducer, undefined, loadSavedState);
  const [confirmNew, setConfirmNew] = useState(false);
  const [toast, setToast] = useState<string | null>(null);
  const [photo, setPhoto] = useState<string | null>(loadSavedPhoto);
  const [viewingPhoto, setViewingPhoto] = useState(false);
  const closePhoto = useCallback(() => setViewingPhoto(false), []);

  useEffect(() => {
    savePhoto(photo);
  }, [photo]);
  const toastTimer = useRef<number | undefined>(undefined);

  setCurrency(state.bill?.currency);

  useEffect(() => {
    saveState(state);
  }, [state]);
  useEffect(() => {
    window.scrollTo(0, 0);
  }, [state.step]);

  const notify = useCallback((message: string) => {
    setToast(message);
    window.clearTimeout(toastTimer.current);
    toastTimer.current = window.setTimeout(() => setToast(null), 2600);
  }, []);

  const { hostDispatch, ensureShared } = useHostSync(state, dispatch, notify);
  const [linkReady, setLinkReady] = useState<string | null>(null);
  const [history, setHistory] = useState<SavedBill[]>(loadHistory);
  const [myVenmo, setMyVenmo] = useState(loadMyVenmo);
  const [editingVenmo, setEditingVenmo] = useState(false);
  // Worth saving to "Unfinished bills" rather than throwing away.
  const keepsCurrent = !!state.bill && (state.people.length > 0 || !!state.sharedTab);

  function startOver() {
    setHistory(archiveState(state));
    setPhoto(null);
    dispatch({ type: "reset" });
  }

  function reopen(saved: SavedBill) {
    // Take it off the list, put whatever's open now away, then bring it back.
    removeFromHistory(saved.savedAt);
    setHistory(keepsCurrent ? archiveState(state) : loadHistory());
    setPhoto(null);
    dispatch({ type: "reopen", state: saved.state });
  }

  // Opened the link to one of your own older shared bills: reopen it here.
  const openedTab = useRef(false);
  useEffect(() => {
    if (!openTabId || openedTab.current) return;
    openedTab.current = true;
    const saved = loadHistory().find((h) => h.state.sharedTab?.id === openTabId);
    if (saved) reopen(saved);
  }, [openTabId]); // eslint-disable-line react-hooks/exhaustive-deps

  function saveVenmo(venmo: string) {
    saveMyVenmo(venmo);
    setMyVenmo(venmo);
    if (state.bill) dispatch({ type: "setVenmo", venmo });
    setEditingVenmo(false);
    notify(venmo ? `Pay links now go to @${venmo}` : "Venmo removed");
  }

  async function sendInvite(text: string) {
    const result = await shareOrCopy(text);
    if (result === "blocked") setLinkReady(text);
    else if (result === "copied") notify("Link copied — paste it into your group chat");
    else if (result === "failed") setLinkReady(text);
  }

  async function invite() {
    if (!state.bill) return;
    try {
      const id = await ensureShared();
      await sendInvite(inviteText(state.bill, tabLink(id)));
    } catch (e) {
      notify(e instanceof Error ? e.message : "Couldn't create a link.");
    }
  }

  const { bill } = state;
  const step = bill ? state.step : "scan";
  const meta = STEPS.find((s) => s.step === step) ?? STEPS[0]!;
  const stepNumber = STEPS.findIndex((s) => s.step === step);

  return (
    <div className="app">
      {step !== "scan" && (
        <header className="topbar">
          <button
            type="button"
            className="icon-btn"
            aria-label="Back"
            onClick={() =>
              meta.back === "scan" ? setConfirmNew(true) : meta.back && dispatch({ type: "goTo", step: meta.back })
            }
          >
            <Icon name="back" />
          </button>
          <div className="topbar-title">
            <span>{meta.title}</span>
            <span className="steps" aria-label={`Step ${stepNumber} of 3`}>
              {[1, 2, 3].map((n) => (
                <span key={n} className={`step-dot ${n <= stepNumber ? "on" : ""}`} />
              ))}
            </span>
          </div>
          <div className="topbar-actions">
            <button
              type="button"
              className="icon-btn"
              aria-label="Venmo for pay links"
              title="Venmo for pay links"
              onClick={() => setEditingVenmo(true)}
            >
              <Icon name="money" />
            </button>
            {photo && (
              <button
                type="button"
                className="icon-btn"
                aria-label="View receipt photo"
                title="View receipt photo"
                onClick={() => setViewingPhoto(true)}
              >
                <Icon name="receipt" />
              </button>
            )}
            <button type="button" className="btn btn-ghost btn-sm" onClick={() => setConfirmNew(true)}>
              New bill
            </button>
          </div>
        </header>
      )}

      {step === "scan" && (
        <ScanStep
          onBill={(b, scanned) => {
            setPhoto(scanned ?? null);
            dispatch({ type: "loadBill", bill: b, venmo: myVenmo });
          }}
          unfinished={history}
          onReopen={reopen}
          onDiscard={(saved) => setHistory(removeFromHistory(saved.savedAt))}
          venmo={myVenmo}
          onEditVenmo={() => setEditingVenmo(true)}
        />
      )}

      {step === "review" && bill && (
        <ReviewStep
          bill={bill}
          onChange={(b) => dispatch({ type: "updateBill", bill: b })}
          onNext={() => dispatch({ type: "goTo", step: "split" })}
          photo={photo}
          onViewPhoto={() => setViewingPhoto(true)}
        />
      )}

      {step === "split" && bill && (
        <SplitStep
          bill={bill}
          people={state.people}
          claims={state.claims}
          activePersonId={state.activePersonId}
          dispatch={hostDispatch}
          onDone={() => dispatch({ type: "goTo", step: "results" })}
          topSlot={
            <LivePanel
              bill={bill}
              people={state.people}
              claims={state.claims}
              payerId={state.payerId}
              tabId={state.sharedTab?.id ?? null}
              onInvite={invite}
              notify={notify}
            />
          }
        />
      )}

      {step === "results" && bill && (
        <ResultsStep
          bill={bill}
          people={state.people}
          claims={state.claims}
          payerId={state.payerId}
          onSetPayer={(id) => dispatch({ type: "setPayer", id })}
          venmo={state.venmo}
          onVenmoChange={(venmo) => dispatch({ type: "setVenmo", venmo })}
          paid={state.paid}
          onSetPaid={(id, cents) => dispatch({ type: "setPaid", id, cents })}
          notify={notify}
        />
      )}

      {confirmNew && (
        <Modal title="Start a new bill?" onClose={() => setConfirmNew(false)}>
          <div className="modal-body">
            <p className="muted">
              {keepsCurrent
                ? "This one is saved under “Unfinished bills” on the first screen, so you can come back to it."
                : "This clears the current receipt."}
            </p>
            <div className="modal-actions">
              <button type="button" className="btn btn-secondary" onClick={() => setConfirmNew(false)}>
                Keep this one
              </button>
              <button
                type="button"
                className="btn btn-danger"
                onClick={() => {
                  setConfirmNew(false);
                  startOver();
                }}
              >
                {keepsCurrent ? "New bill" : "Start over"}
              </button>
            </div>
          </div>
        </Modal>
      )}

      {linkReady && (
        <Modal title="Your link is ready" onClose={() => setLinkReady(null)}>
          <div className="modal-body">
            <p className="muted">Send it to the group so everyone can check off what they ordered.</p>
            <div className="modal-actions">
              <button
                type="button"
                className="btn btn-secondary"
                onClick={() => {
                  void navigator.clipboard
                    ?.writeText(linkReady)
                    .then(() => notify("Copied — paste it into your group chat"))
                    .catch(() => notify("Couldn't copy"));
                  setLinkReady(null);
                }}
              >
                <Icon name="copy" size={18} /> Copy
              </button>
              {typeof navigator.share === "function" && (
                <button
                  type="button"
                  className="btn btn-primary"
                  onClick={() => {
                    const text = linkReady;
                    setLinkReady(null);
                    void navigator.share({ text }).catch(() => undefined);
                  }}
                >
                  <Icon name="share" size={18} /> Share
                </button>
              )}
            </div>
          </div>
        </Modal>
      )}

      {editingVenmo && (
        <VenmoSheet
          initial={state.bill ? state.venmo || myVenmo : myVenmo}
          hasBill={!!state.bill && !!state.sharedTab}
          onSave={saveVenmo}
          onClose={() => setEditingVenmo(false)}
        />
      )}

      {viewingPhoto && photo && <PhotoViewer photo={photo} onClose={closePhoto} />}

      <div className={`toast ${toast ? "show" : ""}`} role="status" aria-live="polite">
        {toast}
      </div>
    </div>
  );
}

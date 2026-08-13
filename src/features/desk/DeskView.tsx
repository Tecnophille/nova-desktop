import { useState, type FormEvent } from "react";
import type { Intention, Task, TaskStatus } from "../../lib/storage";
import { TeachLoop } from "../delight/TeachLoop";

const STATUS_LABEL: Record<TaskStatus, string> = {
  review: "Later",
  progress: "Doing",
  done: "Done",
};

/** Desk — tasks + intentions so users can drive the day, not just watch it. */
export function DeskView({
  tasks,
  intentions,
  onAddTask,
  onSetTaskStatus,
  onRemoveTask,
  onAddIntention,
  onToggleIntention,
  onRemoveIntention,
  onStartFocus,
  onAskCoach,
  nextHint,
  nextLabel,
  onDoNext,
}: {
  tasks: Task[];
  intentions: Intention[];
  onAddTask: (title: string) => void;
  onSetTaskStatus: (id: string, status: TaskStatus) => void;
  onRemoveTask: (id: string) => void;
  onAddIntention: (text: string) => void;
  onToggleIntention: (id: string) => void;
  onRemoveIntention: (id: string) => void;
  onStartFocus: (title?: string) => void;
  onAskCoach: (prompt?: string) => void;
  nextHint?: string;
  nextLabel?: string;
  onDoNext?: () => void;
}) {
  const [taskDraft, setTaskDraft] = useState("");
  const [intentDraft, setIntentDraft] = useState("");

  const openTasks = tasks.filter((t) => t.status !== "done");
  const openIntentions = intentions.filter((i) => !i.done);

  function submitTask(e: FormEvent) {
    e.preventDefault();
    onAddTask(taskDraft);
    setTaskDraft("");
  }

  function submitIntent(e: FormEvent) {
    e.preventDefault();
    onAddIntention(intentDraft);
    setIntentDraft("");
  }

  return (
    <div className="desk-layout page-enter">
      <header className="mode-head">
        <div>
          <p className="mode-kicker">Desk</p>
          <h1>Your list</h1>
          <p className="mode-sub">
            Add a task. Hit Focus when you’re ready.
            {nextHint ? ` Next: ${nextHint}` : ""}
          </p>
        </div>
        <div className="mode-actions">
          <button
            type="button"
            className="btn btn-primary"
            onClick={() =>
              onStartFocus(openTasks[0]?.title ?? openIntentions[0]?.text)
            }
          >
            Focus on first item
          </button>
          {onDoNext && nextLabel ? (
            <button type="button" className="btn btn-quiet" onClick={onDoNext}>
              {nextLabel}
            </button>
          ) : null}
          <button
            type="button"
            className="btn btn-quiet"
            onClick={() => onAskCoach("Help me prioritize what’s on my desk.")}
          >
            Ask Nova to prioritize
          </button>
        </div>
      </header>

      {tasks.length === 0 && intentions.length === 0 ? (
        <div className="empty-teach rise-in">
          <TeachLoop scene="desk" size="md" caption="Write one task → tap Focus. That’s Desk." />
        </div>
      ) : null}

      <div className="desk-grid">
        <section className="desk-panel">
          <div className="panel-head">
            <h2>Tasks</h2>
            <span className="status">{openTasks.length} open</span>
          </div>
          <form className="desk-form" onSubmit={submitTask}>
            <input
              value={taskDraft}
              onChange={(e) => setTaskDraft(e.target.value)}
              placeholder="Add a task…"
              aria-label="New task"
            />
            <button type="submit" className="btn btn-primary btn-small" disabled={!taskDraft.trim()}>
              Add
            </button>
          </form>
          {tasks.length === 0 ? (
            <p className="empty">Nothing queued. Type one action above.</p>
          ) : (
            <ul className="desk-list">
              {tasks.map((t) => (
                <li key={t.id} className={t.status === "done" ? "done" : ""}>
                  <div className="desk-list-main">
                    <strong>{t.title}</strong>
                    <div className="desk-chips">
                      {(Object.keys(STATUS_LABEL) as TaskStatus[]).map((s) => (
                        <button
                          key={s}
                          type="button"
                          className={`chip ${t.status === s ? "on" : ""}`}
                          onClick={() => onSetTaskStatus(t.id, s)}
                        >
                          {STATUS_LABEL[s]}
                        </button>
                      ))}
                    </div>
                  </div>
                  <div className="desk-list-side">
                    {t.status !== "done" ? (
                      <button
                        type="button"
                        className="btn btn-quiet btn-small"
                        onClick={() => onStartFocus(t.title)}
                      >
                        Focus
                      </button>
                    ) : null}
                    <button
                      type="button"
                      className="linkish"
                      onClick={() => onRemoveTask(t.id)}
                      aria-label={`Remove ${t.title}`}
                    >
                      Remove
                    </button>
                  </div>
                </li>
              ))}
            </ul>
          )}
        </section>

        <section className="desk-panel">
          <div className="panel-head">
            <h2>Intentions</h2>
            <span className="status">{openIntentions.length} open</span>
          </div>
          <form className="desk-form" onSubmit={submitIntent}>
            <input
              value={intentDraft}
              onChange={(e) => setIntentDraft(e.target.value)}
              placeholder="What should stay protected…"
              aria-label="New intention"
            />
            <button
              type="submit"
              className="btn btn-primary btn-small"
              disabled={!intentDraft.trim()}
            >
              Add
            </button>
          </form>
          {intentions.length === 0 ? (
            <p className="empty">Name one thing worth protecting today.</p>
          ) : (
            <ul className="desk-list">
              {intentions.map((i) => (
                <li key={i.id} className={i.done ? "done" : ""}>
                  <div className="desk-list-main">
                    <button type="button" className="intent-check" onClick={() => onToggleIntention(i.id)}>
                      <span aria-hidden>{i.done ? "✓" : "○"}</span>
                      {i.text}
                    </button>
                  </div>
                  <button
                    type="button"
                    className="linkish"
                    onClick={() => onRemoveIntention(i.id)}
                    aria-label={`Remove ${i.text}`}
                  >
                    Remove
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

export interface History<T> {
  past: T[];
  present: T;
  future: T[];
}

export type HistoryAction<T> =
  | { type: "change"; update: (present: T) => T }
  | { type: "undo" }
  | { type: "redo" };

export function historyReducer<T>(state: History<T>, action: HistoryAction<T>): History<T> {
  const { past, present, future } = state;
  switch (action.type) {
    case "change":
      return { past: [...past, present], present: action.update(present), future: [] };
    case "undo": {
      const previous = past.at(-1);
      if (previous === undefined) return state;
      return { past: past.slice(0, -1), present: previous, future: [present, ...future] };
    }
    case "redo": {
      const [next, ...rest] = future;
      if (next === undefined) return state;
      return { past: [...past, present], present: next, future: rest };
    }
  }
}

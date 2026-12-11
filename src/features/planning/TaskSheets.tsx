import { createContext, useContext, useState, type ReactNode } from 'react';
import { newTask } from '../../data/actions';
import type { DayKey, Task } from '../../data/types';
import { SlotPicker } from './SlotPicker';
import { TaskEditor } from './TaskEditor';

interface TaskSheetsApi {
  create: (preset?: Partial<Task>) => void;
  edit: (task: Task, day?: DayKey) => void;
  place: (task: Task, day?: DayKey) => void;
}

const Ctx = createContext<TaskSheetsApi>({ create: () => {}, edit: () => {}, place: () => {} });
export const useTaskSheets = () => useContext(Ctx);

type State =
  | { mode: 'edit'; task: Task; isNew: boolean; day?: DayKey }
  | { mode: 'place'; task: Task; day?: DayKey }
  | null;

/** Gère l'ouverture des feuilles de création, modification et placement, depuis n'importe quel écran. */
export function TaskSheetsProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useState<State>(null);
  const api: TaskSheetsApi = {
    create: (preset) => setState({ mode: 'edit', task: newTask(preset), isNew: true }),
    edit: (task, day) => setState({ mode: 'edit', task, isNew: false, day }),
    place: (task, day) => setState({ mode: 'place', task, day }),
  };
  const close = () => setState(null);
  return (
    <Ctx.Provider value={api}>
      {children}
      {state?.mode === 'edit' && <TaskEditor key={state.task.id} task={state.task} isNew={state.isNew} day={state.day} onClose={close} />}
      {state?.mode === 'place' && <SlotPicker task={state.task} initialDay={state.day} onClose={close} />}
    </Ctx.Provider>
  );
}

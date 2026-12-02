import { createWithEqualityFn as create } from "zustand/traditional";

interface EditModeState {
  editMode: boolean;
  setEditMode: (editMode: boolean) => void;
  mutationLoading: boolean;
  setMutationLoading: (loading: boolean) => void;
}

export const useEditMode = create<EditModeState>((set) => ({
  editMode: false,
  setEditMode: (editMode) => set({ editMode }),
  mutationLoading: false,
  setMutationLoading: (loading) => set({ mutationLoading: loading }),
}));

import { create } from 'zustand'

interface AdminSearchState {
	query: string
	setQuery: (query: string) => void
	clearQuery: () => void
}

/** Estado transitorio (no persistido) de la búsqueda contextual en la barra superior del admin. */
export const useAdminSearchStore = create<AdminSearchState>((set) => ({
	query: '',
	setQuery: (query: string) => set({ query }),
	clearQuery: () => set({ query: '' }),
}))

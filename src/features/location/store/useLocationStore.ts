import { create } from 'zustand';
import { persist } from 'zustand/middleware';

export interface SavedLocation {
  id: string;
  address: string;
  lat: number;
  lng: number;
  specificInstructions?: string;
  imageUrl?: string;
  lastUsedAt: number;
}

interface LocationState {
  currentLocation: SavedLocation | null;
  savedLocations: SavedLocation[];
  setCurrentLocation: (location: SavedLocation) => void;
  addSavedLocation: (location: Omit<SavedLocation, 'id' | 'lastUsedAt'>) => void;
  updateSavedLocation: (
    id: string,
    updates: Partial<Omit<SavedLocation, 'id' | 'lastUsedAt'>>,
    makeCurrent?: boolean
  ) => void;
  updateCurrentLocationLabel: (label: string) => void;
  removeSavedLocation: (id: string) => void;
  clearSavedLocations: () => void;
  isPickerOpen: boolean;
  setPickerOpen: (isOpen: boolean) => void;
}

const cleanPlusCode = (address: string): string => {
  if (!address) return '';
  const cleaned = address.replace(/^[A-Z0-9]{4,8}\+[A-Z0-9]{2,4}(,\s*)?/i, '');
  return cleaned.trim() || address;
};

const isExactSameDestination = (
  a: Pick<SavedLocation, 'address' | 'lat' | 'lng' | 'specificInstructions'>,
  b: Pick<SavedLocation, 'address' | 'lat' | 'lng' | 'specificInstructions'>
): boolean => {
  const addrA = cleanPlusCode(a.address).toLowerCase();
  const addrB = cleanPlusCode(b.address).toLowerCase();
  const spotA = (a.specificInstructions || '').trim().toLowerCase();
  const spotB = (b.specificInstructions || '').trim().toLowerCase();
  const closeCoords =
    Math.abs(a.lat - b.lat) < 0.00025 && Math.abs(a.lng - b.lng) < 0.00025;
  return addrA === addrB && spotA === spotB && closeCoords;
};

export const useLocationStore = create<LocationState>()(
  persist(
    (set) => ({
      currentLocation: null,
      savedLocations: [],
      isPickerOpen: false,
      setPickerOpen: (isOpen) => set({ isPickerOpen: isOpen }),
      setCurrentLocation: (location) => set((state) => {
        const cleanedLocation = { ...location, address: cleanPlusCode(location.address), lastUsedAt: Date.now() };
        const exists = state.savedLocations.some((loc) => loc.id === cleanedLocation.id);
        const updatedSaved = exists
          ? state.savedLocations.map(loc =>
              loc.id === cleanedLocation.id ? { ...loc, ...cleanedLocation } : loc
            )
          : [cleanedLocation, ...state.savedLocations].slice(0, 10);
        return { currentLocation: cleanedLocation, savedLocations: updatedSaved };
      }),
      addSavedLocation: (location) => set((state) => {
        const cleanedAddr = cleanPlusCode(location.address);
        const trimmedSpot = location.specificInstructions?.trim() || undefined;
        const newLocation: SavedLocation = {
          ...location,
          address: cleanedAddr,
          specificInstructions: trimmedSpot,
          id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
          lastUsedAt: Date.now(),
        };
        // Record every distinct destination as a new item (only collapse exact identical duplicates)
        const remaining = state.savedLocations.filter(
          (loc) => !isExactSameDestination(loc, newLocation)
        );
        const newSaved = [newLocation, ...remaining].slice(0, 10);
        return { 
          savedLocations: newSaved,
          currentLocation: newLocation
        };
      }),
      updateSavedLocation: (id, updates, makeCurrent = true) => set((state) => {
        const existing = state.savedLocations.find((loc) => loc.id === id);
        if (!existing) return state;

        const updatedLoc: SavedLocation = {
          ...existing,
          ...updates,
          address: updates.address !== undefined ? cleanPlusCode(updates.address) : existing.address,
          specificInstructions:
            updates.specificInstructions !== undefined
              ? updates.specificInstructions.trim() || undefined
              : existing.specificInstructions,
          lastUsedAt: Date.now(),
        };

        const updatedSaved = state.savedLocations.map((loc) =>
          loc.id === id ? updatedLoc : loc
        );

        return {
          savedLocations: updatedSaved,
          currentLocation:
            makeCurrent || state.currentLocation?.id === id
              ? updatedLoc
              : state.currentLocation,
        };
      }),
      updateCurrentLocationLabel: (label) => set((state) => {
        if (!state.currentLocation) return state;
        const trimmed = label.trim();
        const updatedCurrent: SavedLocation = {
          ...state.currentLocation,
          specificInstructions: trimmed || undefined,
          lastUsedAt: Date.now(),
        };
        const existsById = state.savedLocations.some((loc) => loc.id === updatedCurrent.id);
        const updatedSaved = existsById
          ? state.savedLocations.map((loc) =>
              loc.id === updatedCurrent.id
                ? { ...loc, specificInstructions: trimmed || undefined, lastUsedAt: Date.now() }
                : loc
            )
          : [updatedCurrent, ...state.savedLocations].slice(0, 10);
        return {
          currentLocation: updatedCurrent,
          savedLocations: updatedSaved,
        };
      }),
      removeSavedLocation: (id) => set((state) => {
        const remaining = state.savedLocations.filter((loc) => loc.id !== id);
        const nextCurrent =
          state.currentLocation?.id === id
            ? (remaining[0] || null)
            : state.currentLocation;
        return {
          savedLocations: remaining,
          currentLocation: nextCurrent,
        };
      }),
      clearSavedLocations: () => set({
        savedLocations: [],
        currentLocation: null,
      }),
    }),
    {
      name: 'tulete-location-storage',
    }
  )
);

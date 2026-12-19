import { useFocusEffect } from 'expo-router';
import { useEffect } from 'react';

/**
 * Loads when the screen is built and refreshes each time it's shown. Tabs are
 * built up front (lazy: false), so their data is ready before you switch to
 * them instead of flashing an empty state first. Pass a stable callback (useCallback).
 */
export function useWarmFocus(load: () => void) {
  useEffect(() => { load(); }, [load]);
  useFocusEffect(load);
}

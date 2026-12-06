import { useAppLoads, useAppSettings } from '../contexts/DataContext';
import { useAuth } from '../contexts/AuthContext';
import { DashboardPage } from './DashboardPage';
import { generateId } from '../lib/calc';
import type { Load } from '../types';

export function DashboardRoute() {
  const { loads, addLoad, removeLoad, updateLoad, reorderLoads, clearLoads } = useAppLoads();
  const { company, carrier, savedCarriers, savedDispatchers, loadSavedCarrier } = useAppSettings();
  const { profile, canUploadFile, canAddManual, refreshProfile } = useAuth();

  const handleLoadExtracted = async (load: Load): Promise<Load | undefined> => {
    const saved = await addLoad(load, 'extract');
    await refreshProfile();
    return saved;
  };

  const handleManualLoad = async (data: Omit<Load, 'id'>): Promise<Load | undefined> => {
    const saved = await addLoad({ ...data, id: generateId() }, 'manual');
    await refreshProfile();
    return saved;
  };

  return (
    <DashboardPage
      loads={loads}
      company={company}
      carrier={carrier}
      savedCarriers={savedCarriers ?? []}
      savedDispatchers={savedDispatchers ?? []}
      profile={profile}
      canUploadFile={canUploadFile}
      canAddManual={canAddManual}
      onSelectDriver={loadSavedCarrier}
      onLoadExtracted={handleLoadExtracted}
      onManualLoad={handleManualLoad}
      onRemoveLoad={id => removeLoad(id).catch(console.error)}
      onUpdateLoad={(id, updates) => updateLoad(id, updates).catch(console.error)}
      onReorderLoads={ids => reorderLoads(ids).catch(console.error)}
      onClearLoads={() => clearLoads().catch(console.error)}
    />
  );
}

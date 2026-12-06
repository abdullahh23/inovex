import { useAppLoads, useAppSettings } from '../contexts/DataContext';
import { DriversPage } from './DriversPage';

export function DriversRoute() {
  const { loads, removeLoad, updateLoad, reorderLoads } = useAppLoads();
  const {
    company,
    carrier,
    savedCarriers,
    savedDispatchers,
    addSavedCarrier,
    updateSavedCarrier,
    removeSavedCarrier,
    loadSavedCarrier,
  } = useAppSettings();

  return (
    <DriversPage
      carrier={carrier}
      savedCarriers={savedCarriers ?? []}
      savedDispatchers={savedDispatchers ?? []}
      openLoads={loads}
      companyDispatchPct={company.dispatchPercentage}
      onAddDriver={addSavedCarrier}
      onUpdateDriver={updateSavedCarrier}
      onRemoveDriver={removeSavedCarrier}
      onSelectActiveDriver={loadSavedCarrier}
      onUpdateLoad={(id, updates) => updateLoad(id, updates).catch(console.error)}
      onRemoveLoad={id => removeLoad(id).catch(console.error)}
      onReorderLoads={ids => reorderLoads(ids).catch(console.error)}
    />
  );
}

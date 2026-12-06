import { useAppLoads, useAppSettings } from '../contexts/DataContext';
import { DispatchersPage } from './DispatchersPage';

export function DispatchersRoute() {
  const { allLoads, updateLoad, removeLoad } = useAppLoads();
  const {
    company,
    savedCarriers,
    savedDispatchers,
    addDispatcher,
    updateDispatcher,
    removeDispatcher,
  } = useAppSettings();

  return (
    <DispatchersPage
      dispatchers={savedDispatchers ?? []}
      savedCarriers={savedCarriers ?? []}
      allLoads={allLoads}
      company={company}
      onAddDispatcher={addDispatcher}
      onUpdateDispatcher={updateDispatcher}
      onRemoveDispatcher={removeDispatcher}
      onUpdateLoad={updateLoad}
      onRemoveLoad={removeLoad}
    />
  );
}

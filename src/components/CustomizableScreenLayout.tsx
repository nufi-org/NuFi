  const [selectedItemId, setSelectedItemId] = useState<string | null>(null);

  // Clear selection when exiting edit mode
  if (!activeEditMode && selectedItemId !== null) {
    setSelectedItemId(null);
  }

  const selectedItem = useMemo(
    () => visibleItems.find((entry) => entry.instanceId === selectedItemId),
    [visibleItems, selectedItemId],
  );
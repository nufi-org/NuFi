import { useCallback } from "react";

export function useFieldChangeHandlers({
  setName,
  setServingsText,
  setVolumeText,
  touch,
}: {
  setName: (value: string) => void;
  setServingsText: (value: string) => void;
  setVolumeText: (value: string) => void;
  touch: () => void;
}) {
  const handleNameChange = useCallback(
    (value: string) => {
      setName(value);
      touch();
    },
    [setName, touch],
  );
  const handleServingsChange = useCallback(
    (value: string) => {
      setServingsText(value);
      touch();
    },
    [setServingsText, touch],
  );
  const handleVolumeChange = useCallback(
    (value: string) => {
      setVolumeText(value);
      touch();
    },
    [setVolumeText, touch],
  );
  return { handleNameChange, handleServingsChange, handleVolumeChange };
}

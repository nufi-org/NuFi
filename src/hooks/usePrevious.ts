import { useEffect, useRef } from "react";

const usePreviousValue = <T>(value: T): T | undefined => {
  const ref = useRef<T | undefined>(undefined);
  useEffect(() => {
    ref.current = value;
  });
  // This hook intentionally returns the value recorded after the previous commit.
  // eslint-disable-next-line react-hooks/refs
  return ref.current;
};

export default usePreviousValue;

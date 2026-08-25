import React from "react";

/** Returns a stable callback whose implementation always sees the latest render. */
export function useEventCallback<TArgs extends unknown[], TResult>(
  callback: (...args: TArgs) => TResult
): (...args: TArgs) => TResult {
  const callbackRef = React.useRef(callback);
  React.useLayoutEffect(() => {
    callbackRef.current = callback;
  }, [callback]);
  return React.useCallback((...args: TArgs) => callbackRef.current(...args), []);
}

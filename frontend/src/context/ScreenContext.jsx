import { createContext, useContext, useEffect, useMemo, useState } from 'react'

const ScreenContext = createContext(null)

export function ScreenContextProvider({ children }) {
  const [pageContext, setPageContext] = useState({})
  const value = useMemo(() => ({ pageContext, setPageContext }), [pageContext])
  return <ScreenContext.Provider value={value}>{children}</ScreenContext.Provider>
}

export function useScreenContext(value) {
  const context = useContext(ScreenContext)
  const serialized = JSON.stringify(value ?? {})
  useEffect(() => {
    if (!context) return undefined
    context.setPageContext(JSON.parse(serialized))
    return () => context.setPageContext({})
  }, [context?.setPageContext, serialized])
}

export function useCurrentScreenContext() {
  return useContext(ScreenContext)?.pageContext ?? {}
}

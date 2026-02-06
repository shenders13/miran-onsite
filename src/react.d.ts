declare global {
  namespace React {
    type CSSProperties = {
      [key: string]: string | number | undefined
    }
    type Ref<T> = { current: T | null } | ((instance: T | null) => void) | null
  }
  const React: {
    useState: <T>(initialValue: T) => [T, (value: T | ((prev: T) => T)) => void]
    useEffect: (effect: () => void | (() => void), deps?: any[]) => void
    useCallback: <T extends (...args: any[]) => any>(callback: T, deps: any[]) => T
    useMemo: <T>(factory: () => T, deps: any[]) => T
    useRef: <T>(initialValue: T) => { current: T }
    useImperativeHandle: <T, R extends T>(ref: React.Ref<T> | undefined, createHandle: () => R, deps?: any[]) => void
    forwardRef: <T, P = {}>(render: (props: P, ref: React.Ref<T>) => JSX.Element | null) => (props: P & { ref?: React.Ref<T> }) => JSX.Element | null
    createElement: (type: any, props?: any, ...children: any[]) => any
    Fragment: any
    ReactNode: any
    CSSProperties: React.CSSProperties
  }
  const __CURRENT_USER__: {
    id: string
    email: string
    name: string,
    isEmployee: boolean,
    avatarUrl: string,
  } | undefined

  namespace JSX {
    interface Element { }
    interface IntrinsicElements {
      [elemName: string]: any
    }
    interface ElementAttributesProperty {
      props: {}
    }
    interface IntrinsicAttributes {
      key?: string | number | null
    }
  }
}

export { } 
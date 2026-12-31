import * as R from "react/jsx-dev-runtime";
import type { ElementType, Key } from "react";
import { translateProps } from "./translate";

export const Fragment = R.Fragment;
export const jsxDEV = (type: ElementType, props: unknown, key: Key | undefined, isStatic: boolean, source?: unknown, self?: unknown) =>
  (R.jsxDEV as (...a: unknown[]) => unknown)(type, translateProps(props), key, isStatic, source, self);
export type { JSX } from "react/jsx-runtime";

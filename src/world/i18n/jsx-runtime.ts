// JSX runtime for the 3D explorer: the same as React's, with its interface text translated as it is rendered.
import * as R from "react/jsx-runtime";
import type { ElementType, Key } from "react";
import { translateProps } from "./translate";

export const Fragment = R.Fragment;
export const jsx = (type: ElementType, props: unknown, key?: Key) => R.jsx(type, translateProps(props), key);
export const jsxs = (type: ElementType, props: unknown, key?: Key) => R.jsxs(type, translateProps(props), key);
export type { JSX } from "react/jsx-runtime";

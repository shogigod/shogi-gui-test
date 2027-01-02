// Web connector layer: a single absolutely positioned SVG over the tree
// canvas. Each parent-child link is one smooth cubic path (straight when
// the rows align). SVG is a browser primitive, so no extra dependency is
// needed and every host bundling this source with react-native-web gets
// it without configuration.
import React from "react";
import type { TreeConnectorsProps } from "./TreeConnectors";

export function TreeConnectors({ width, height, paths }: TreeConnectorsProps): React.JSX.Element {
  return (
    <svg
      width={width}
      height={height}
      viewBox={`0 0 ${width} ${height}`}
      style={{ position: "absolute", left: 0, top: 0, pointerEvents: "none" }}
    >
      {paths.map((path) => (
        <path
          key={path.key}
          d={path.d}
          fill="none"
          stroke={path.color}
          strokeWidth={1}
          strokeDasharray={path.dash}
        />
      ))}
    </svg>
  );
}

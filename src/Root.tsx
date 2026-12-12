import React from "react";
import { Composition } from "remotion";
import { Zmanim } from "./Zmanim";
import { Job, SAMPLE_JOB } from "./job";
import { FPS, buildTimeline } from "./timeline";

export const Root: React.FC = () => (
  <Composition
    id="Zmanim"
    component={Zmanim as any}
    width={1080}
    height={1920}
    fps={FPS}
    durationInFrames={buildTimeline(SAMPLE_JOB).frames}
    defaultProps={{ job: SAMPLE_JOB }}
    calculateMetadata={({ props }) => ({ durationInFrames: buildTimeline((props as { job: Job }).job).frames })}
  />
);

"use client";

import dynamic from "next/dynamic";

// The demos are drawn in the browser and come after the text, so the page can be read at once.
const Waiting = () => <div className="aspect-video rounded-xl bg-card" />;

export const Demo = dynamic(() => import("@/components/demos/topic-demo").then((file) => file.TopicPlayer), { ssr: false, loading: Waiting });
export const DemoThumb = dynamic(() => import("@/components/demos/topic-demo").then((file) => file.TopicThumb), { ssr: false });
export const DemoPicker = dynamic(() => import("@/components/demos/topic-demo").then((file) => file.TopicPicker), { ssr: false, loading: Waiting });

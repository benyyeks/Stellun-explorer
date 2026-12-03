import { createFileRoute } from "@tanstack/react-router";
import { FlowWorkspace } from "@/components/flow/flow-workspace";

export const Route = createFileRoute("/flow")({
  head: () => ({
    meta: [
      { title: "2D Flow Tunnel · STELLUN" },
      {
        name: "description",
        content:
          "Virtual 2D wind tunnel lab: airfoils and simple bodies, angle of attack, and educational flow inspection inside STELLUN.",
      },
      { property: "og:title", content: "2D Flow Tunnel · STELLUN" },
      {
        property: "og:description",
        content:
          "Inspect airfoils and canonical sections in a client-side 2D test section.",
      },
    ],
  }),
  component: FlowPage,
});

function FlowPage() {
  return (
    <main className="flow-page">
      <FlowWorkspace />
    </main>
  );
}

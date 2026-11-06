import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const badgeVariants = cva(
  "inline-flex items-center gap-1.5 rounded-full px-2.5 py-0.5 text-xs font-bold whitespace-nowrap",
  {
    variants: {
      variant: {
        default: "bg-sunk text-indigo dark:text-ink",
        verified: "bg-mint-tint text-ink-fixed",
        pending: "bg-sunny-tint text-ink-fixed",
        high: "bg-coral-deep text-white",
        medium: "bg-sunny text-ink-fixed",
        low: "bg-lilac text-indigo",
        suspended: "bg-coral-tint text-ink-fixed",
        banned: "bg-ink-fixed text-cream",
        outline: "bg-card text-ink ring-1 ring-line",
      },
    },
    defaultVariants: { variant: "default" },
  },
);

function Badge({ className, variant, ...props }: React.ComponentProps<"span"> & VariantProps<typeof badgeVariants>) {
  return <span className={cn(badgeVariants({ variant }), className)} {...props} />;
}

export { Badge, badgeVariants };

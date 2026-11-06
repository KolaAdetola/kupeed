import * as React from "react";
import { cva, type VariantProps } from "class-variance-authority";
import { cn } from "@/lib/utils";

const buttonVariants = cva(
  "inline-flex shrink-0 items-center justify-center gap-2 rounded-md text-sm font-bold whitespace-nowrap transition-colors disabled:pointer-events-none disabled:opacity-50 [&_svg]:size-4",
  {
    variants: {
      variant: {
        default: "bg-primary text-primary-foreground hover:bg-indigo-soft",
        coral: "bg-coral text-ink-fixed hover:bg-[#f2563f]",
        success: "bg-mint text-ink-fixed hover:bg-[#27b096]",
        outline: "border-2 border-primary bg-card text-primary hover:bg-sunk dark:border-muted dark:text-ink",
        secondary: "bg-secondary text-secondary-foreground hover:bg-lilac dark:hover:bg-indigo-soft",
        destructive: "bg-coral-tint text-coral-deep hover:bg-[#ffd3ca]",
        ghost: "hover:bg-sunk",
        link: "text-coral-text underline-offset-4 hover:underline",
      },
      size: {
        default: "h-11 px-4",
        sm: "h-9 px-3",
        lg: "h-12 px-6 text-base",
        icon: "size-10",
      },
    },
    defaultVariants: { variant: "default", size: "default" },
  },
);

function Button({
  className,
  variant,
  size,
  type = "button",
  ...props
}: React.ComponentProps<"button"> & VariantProps<typeof buttonVariants>) {
  return <button type={type} className={cn(buttonVariants({ variant, size }), className)} {...props} />;
}

export { Button, buttonVariants };

import * as React from "react";
import { cn } from "@/lib/utils";

const field =
  "w-full rounded-md border-[1.5px] border-input bg-card px-3 text-sm text-ink outline-none placeholder:text-muted focus:border-primary focus:ring-4 focus:ring-accent dark:focus:border-muted";

function Input({ className, ...props }: React.ComponentProps<"input">) {
  return <input className={cn(field, "h-11", className)} {...props} />;
}

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return <textarea className={cn(field, "min-h-20 py-2.5", className)} {...props} />;
}

function Select({ className, ...props }: React.ComponentProps<"select">) {
  return <select className={cn(field, "h-11", className)} {...props} />;
}

function Label({ className, ...props }: React.ComponentProps<"label">) {
  return <label className={cn("text-xs font-bold tracking-wide text-muted uppercase", className)} {...props} />;
}

export { Input, Textarea, Select, Label };

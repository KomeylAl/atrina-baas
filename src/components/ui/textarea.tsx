import * as React from "react"

import { cn } from "@/lib/utils"

function Textarea({ className, ...props }: React.ComponentProps<"textarea">) {
  return (
    <textarea
      data-slot="textarea"
      className={cn(
        "border-input placeholder:text-muted-foreground/80 flex field-sizing-content min-h-20 w-full rounded-lg border bg-card/45 px-3.5 py-3 text-base shadow-[0_1px_0_0_oklch(1_0_0/0.03)_inset] transition-[color,box-shadow,border-color,background-color] outline-none hover:border-primary/25 focus-visible:border-primary/60 focus-visible:bg-card/70 focus-visible:ring-ring/25 focus-visible:ring-[3px] aria-invalid:ring-destructive/20 dark:aria-invalid:ring-destructive/40 aria-invalid:border-destructive disabled:cursor-not-allowed disabled:opacity-50 md:text-sm",
        className
      )}
      {...props}
    />
  )
}

export { Textarea }

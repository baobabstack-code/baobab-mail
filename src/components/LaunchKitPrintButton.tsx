"use client";

import { Printer } from "lucide-react";
import { Button } from "./ui/primitives";

export default function LaunchKitPrintButton() {
  return (
    <Button
      type="button"
      variant="primary"
      size="lg"
      className="no-print"
      onClick={() => window.print()}
    >
      <Printer size={15} /> Print or save PDF
    </Button>
  );
}

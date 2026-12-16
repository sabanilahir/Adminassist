"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select";
import { Download, Loader2 } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";

export function DownloadExcelButton({ contracts = [] }: { contracts?: any[] }) {
  const { toast } = useToast();
  const [isDownloading, setIsDownloading] = useState(false);
  const [selectedContractId, setSelectedContractId] = useState("all");
  const [selectedMonth, setSelectedMonth] = useState("");

  const handleDownload = async () => {
    setIsDownloading(true);
    try {
      const params = new URLSearchParams();
      if (selectedContractId && selectedContractId !== "all") {
        params.set("contractId", selectedContractId);
      }
      if (selectedMonth) {
        params.set("month", selectedMonth);
      }
      const query = params.toString();
      const response = await fetch(`/api/reports/excel${query ? `?${query}` : ""}`, {
        credentials: "include",
      });

      if (!response.ok) {
        throw new Error("Failed to download Excel");
      }

      const blob = await response.blob();
      const url = window.URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `tickets-report-${selectedMonth || new Date().toISOString().split("T")[0]}.xlsx`;
      document.body.appendChild(a);
      a.click();
      document.body.removeChild(a);
      window.URL.revokeObjectURL(url);
    } catch (error) {
      console.error("Error downloading Excel:", error);
      toast({
        variant: "destructive",
        title: "Gagal Mengunduh Excel",
        description: "Terjadi kesalahan saat mengekspor laporan Excel.",
      });
    } finally {
      setIsDownloading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">Filter Bulan (Opsional)</Label>
          <input
            type="month"
            value={selectedMonth}
            onChange={(e) => setSelectedMonth(e.target.value)}
            className="w-full h-10 px-3 rounded-md border border-input bg-background text-sm shadow-sm focus:outline-none focus:ring-1 focus:ring-ring"
          />
        </div>

        <div className="space-y-1.5">
          <Label className="text-xs font-medium text-muted-foreground">Kontrak</Label>
          <Select value={selectedContractId} onValueChange={setSelectedContractId}>
            <SelectTrigger className="h-10">
              <SelectValue placeholder="Semua Kontrak" />
            </SelectTrigger>
            <SelectContent>
              <SelectItem value="all">Semua Kontrak yang Diizinkan</SelectItem>
              {contracts.map((c: any) => (
                <SelectItem key={c.id} value={c.id}>
                  {c.contractNumber || "No Number"} - {c.customer?.company || c.customer?.name}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </div>
      </div>

      <Button
        className="w-full h-10 bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900"
        onClick={handleDownload}
        disabled={isDownloading}
      >
        {isDownloading ? (
          <>
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            Generating Excel...
          </>
        ) : (
          <>
            <Download className="h-4 w-4 mr-2" />
            Download Excel Report
          </>
        )}
      </Button>
    </div>
  );
}

"use client";

import { useState, useEffect } from "react";
import { useSession } from "next-auth/react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { ArrowLeft, Loader2, Save, ShieldCheck, Clock } from "lucide-react";
import { useToast } from "@/components/ui/use-toast";

export default function SecuritySettingsPage() {
  const { data: session } = useSession();
  const router = useRouter();
  const { toast } = useToast();

  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  const [idleMinutes, setIdleMinutes] = useState(30);
  const [warningMinutes, setWarningMinutes] = useState(2);
  const [maxHours, setMaxHours] = useState(8);

  useEffect(() => {
    if (!session) return;
    if ((session.user as any)?.role !== "ADMIN") {
      router.push("/");
      return;
    }

    async function load() {
      try {
        const res = await fetch("/api/settings/security");
        if (res.ok) {
          const data = await res.json();
          setIdleMinutes(data.sessionIdleTimeoutMinutes ?? 30);
          setWarningMinutes(data.sessionWarningMinutes ?? 2);
          setMaxHours(data.sessionMaxHours ?? 8);
        }
      } catch (err) {
        console.error("Gagal memuat konfigurasi keamanan:", err);
      } finally {
        setLoading(false);
      }
    }
    void load();
  }, [session, router]);

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (warningMinutes >= idleMinutes) {
      toast({
        variant: "destructive",
        title: "Validasi Gagal",
        description: "Waktu peringatan harus lebih kecil dari batas idle timeout.",
      });
      return;
    }

    setSaving(true);
    try {
      const res = await fetch("/api/settings/security", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          sessionIdleTimeoutMinutes: idleMinutes,
          sessionWarningMinutes: warningMinutes,
          sessionMaxHours: maxHours,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        throw new Error(data.error || "Gagal menyimpan pengaturan.");
      }

      setIdleMinutes(data.settings.sessionIdleTimeoutMinutes);
      setWarningMinutes(data.settings.sessionWarningMinutes);
      setMaxHours(data.settings.sessionMaxHours);

      toast({
        title: "Pengaturan Disimpan",
        description: "Kebijakan timeout sesi telah diperbarui.",
      });
      router.refresh();
    } catch (err: any) {
      toast({
        variant: "destructive",
        title: "Gagal Menyimpan",
        description: err.message || "Terjadi kesalahan sistem.",
      });
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <div className="flex h-64 items-center justify-center">
        <Loader2 className="h-7 w-7 animate-spin text-muted-foreground" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-3xl">
      <div>
        <Link
          href="/admin/settings"
          className="inline-flex items-center text-xs text-muted-foreground hover:text-foreground mb-2"
        >
          <ArrowLeft className="h-3.5 w-3.5 mr-1" /> Kembali ke Pengaturan
        </Link>
        <h1 className="text-2xl font-bold tracking-tight flex items-center gap-2 text-slate-900 dark:text-slate-100">
          <ShieldCheck className="h-6 w-6" />
          Keamanan &amp; Kebijakan Sesi
        </h1>
        <p className="text-sm text-muted-foreground mt-1">
          Atur batas waktu tidak aktif (idle timeout), modal peringatan, dan masa berlaku maksimal sesi login.
        </p>
      </div>

      <Card className="border-slate-200/80">
        <CardHeader>
          <CardTitle className="text-base font-semibold flex items-center gap-2">
            <Clock className="h-4 w-4 text-slate-600" />
            Konfigurasi Timeout Sesi
          </CardTitle>
          <CardDescription className="text-xs">
            Sesi yang tidak aktif melewati batas waktu akan otomatis diakhiri baik di sisi browser maupun token server.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSubmit} className="space-y-5">
            <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
              <div className="space-y-1.5">
                <Label htmlFor="idle-minutes" className="text-xs font-medium">
                  Idle Timeout (Menit) <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="idle-minutes"
                  type="number"
                  min={5}
                  max={480}
                  value={idleMinutes}
                  onChange={(e) => setIdleMinutes(Number(e.target.value))}
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Default: 30 menit (rentang 5–480 menit).
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="warning-minutes" className="text-xs font-medium">
                  Peringatan Sebelum Logout (Menit) <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="warning-minutes"
                  type="number"
                  min={1}
                  max={Math.max(1, idleMinutes - 1)}
                  value={warningMinutes}
                  onChange={(e) => setWarningMinutes(Number(e.target.value))}
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Default: 2 menit sebelum sesi berakhir.
                </p>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="max-hours" className="text-xs font-medium">
                  Maksimum Durasi Sesi (Jam) <span className="text-red-500">*</span>
                </Label>
                <Input
                  id="max-hours"
                  type="number"
                  min={1}
                  max={24}
                  value={maxHours}
                  onChange={(e) => setMaxHours(Number(e.target.value))}
                  required
                />
                <p className="text-[11px] text-muted-foreground">
                  Default: 8 jam wajib login ulang (maks 24 jam).
                </p>
              </div>
            </div>

            <div className="rounded-md bg-slate-50/60 dark:bg-slate-900/40 border border-slate-200/80 dark:border-slate-800 p-3.5 text-xs text-slate-600 dark:text-slate-400">
              Dengan konfigurasi saat ini, jika pengguna tidak aktif selama{" "}
              <strong className="text-slate-900 dark:text-slate-100">{Math.max(1, idleMinutes - warningMinutes)} menit</strong>,
              modal peringatan akan muncul selama{" "}
              <strong className="text-slate-900 dark:text-slate-100">{warningMinutes} menit</strong> sebelum logout otomatis pada menit ke-{idleMinutes}.
            </div>

            <div className="flex justify-end pt-2">
              <Button
                type="submit"
                disabled={saving}
                className="bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 text-xs font-medium"
              >
                {saving ? (
                  <Loader2 className="h-3.5 w-3.5 mr-1.5 animate-spin" />
                ) : (
                  <Save className="h-3.5 w-3.5 mr-1.5" />
                )}
                Simpan Kebijakan
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>
    </div>
  );
}

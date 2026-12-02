import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import {
  Cpu,
  Pencil,
  Pill,
  Play,
  Plug,
  Plus,
  Trash2,
  Unplug,
  UserPlus,
  Users,
} from "lucide-react";
import { useEffect, useState, type FormEvent } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  api,
  ApiError,
  type AdminUser,
  type Medication,
  type Role,
  type SerialPort,
} from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import type { LiveState } from "@/medtrack/live/types";
import { VisionShell } from "@/medtrack/ui/SwissShell";

export const Route = createFileRoute("/admin")({
  ssr: false,
  beforeLoad: ({ context }) => requireAuth(context.queryClient, { role: "ADMIN" }),
  head: () => ({
    meta: [{ title: "Administración · MEDTRACK 360" }],
  }),
  component: AdminPage,
});

interface AdminSettings {
  systemEnabled: boolean;
  telegramEnabled: boolean;
}

const EMPTY_MED_FORM = {
  name: "",
  rfidTag: "",
  targetTempC: "24",
  tempToleranceC: "4",
  room: "1" as "1" | "2",
  stock: "10",
};

function normalizeRfid(raw: string) {
  return raw.trim().toUpperCase().replace(/\s+/g, " ");
}

function AdminPage() {
  const queryClient = useQueryClient();
  const [activeTab, setActiveTab] = useState("sistema");

  const { data: settings } = useQuery({
    queryKey: ["admin", "settings"],
    queryFn: () => api<AdminSettings>("/admin/settings"),
  });

  const { data: deviceState, refetch: refetchDevice } = useQuery({
    queryKey: ["device", "state"],
    queryFn: () => api<LiveState>("/device/state"),
    refetchInterval: 4000,
  });

  const { data: ports = [], refetch: refetchPorts } = useQuery({
    queryKey: ["admin", "serial", "ports"],
    queryFn: () => api<SerialPort[]>("/admin/serial/ports"),
  });

  const [selectedPort, setSelectedPort] = useState("SIM");
  const [simTag, setSimTag] = useState("D6 90 16 9E");

  useEffect(() => {
    if (ports.length > 0 && selectedPort === "SIM" && deviceState?.connection.path) {
      setSelectedPort(deviceState.connection.path);
    }
  }, [ports, deviceState, selectedPort]);

  const updateSettings = useMutation({
    mutationFn: (patch: Partial<AdminSettings>) =>
      api<AdminSettings>("/admin/settings", { method: "PATCH", body: patch }),
    onSuccess: (next) => {
      queryClient.setQueryData(["admin", "settings"], next);
      toast.success("Configuración actualizada.");
      void refetchDevice();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Error al actualizar configuración.");
    },
  });

  const connectSerial = useMutation({
    mutationFn: (path: string) =>
      api("/admin/serial/connect", { method: "POST", body: { path, baudRate: 115200 } }),
    onSuccess: () => {
      toast.success(`Conectado a ${selectedPort}`);
      void refetchDevice();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "No se pudo conectar el puerto.");
    },
  });

  const disconnectSerial = useMutation({
    mutationFn: () => api("/admin/serial/disconnect", { method: "POST" }),
    onSuccess: () => {
      toast.success("Puerto desconectado.");
      void refetchDevice();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "No se pudo desconectar.");
    },
  });

  const sendCommand = useMutation({
    mutationFn: (body: Record<string, unknown>) =>
      api("/admin/device/command", { method: "POST", body }),
    onSuccess: (_, vars) => {
      toast.success(`Comando ${String(vars.cmd)} enviado.`);
      void refetchDevice();
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Error al enviar comando.");
    },
  });

  const { data: medications = [], isLoading: loadingMeds } = useQuery({
    queryKey: ["medications"],
    queryFn: () => api<Medication[]>("/medications"),
  });

  const [editingMedId, setEditingMedId] = useState<number | null>(null);
  const [medForm, setMedForm] = useState(EMPTY_MED_FORM);

  const saveMedication = useMutation({
    mutationFn: (payload: {
      id: number | null;
      data: {
        name: string;
        rfidTag: string;
        targetTempC: number;
        tempToleranceC: number;
        room: 1 | 2;
        stock: number;
      };
    }) =>
      payload.id
        ? api<Medication>(`/medications/${payload.id}`, { method: "PATCH", body: payload.data })
        : api<Medication>("/medications", { method: "POST", body: payload.data }),
    onSuccess: () => {
      toast.success(editingMedId ? "Medicamento actualizado." : "Medicamento creado.");
      setEditingMedId(null);
      setMedForm(EMPTY_MED_FORM);
      void queryClient.invalidateQueries({ queryKey: ["medications"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "Error al guardar medicamento.");
    },
  });

  const deleteMedication = useMutation({
    mutationFn: (id: number) => api(`/medications/${id}`, { method: "DELETE" }),
    onSuccess: () => {
      toast.success("Medicamento eliminado.");
      void queryClient.invalidateQueries({ queryKey: ["medications"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "No se pudo eliminar.");
    },
  });

  const onMedSubmit = (e: FormEvent) => {
    e.preventDefault();
    const tag = normalizeRfid(medForm.rfidTag);
    if (!medForm.name.trim() || !tag) {
      toast.error("Nombre y tag RFID son obligatorios.");
      return;
    }
    saveMedication.mutate({
      id: editingMedId,
      data: {
        name: medForm.name.trim(),
        rfidTag: tag,
        targetTempC: Number(medForm.targetTempC),
        tempToleranceC: Number(medForm.tempToleranceC),
        room: Number(medForm.room) === 2 ? 2 : 1,
        stock: Math.max(0, Math.trunc(Number(medForm.stock))),
      },
    });
  };

  const { data: users = [], isLoading: loadingUsers } = useQuery({
    queryKey: ["admin", "users"],
    queryFn: () => api<AdminUser[]>("/admin/users"),
  });

  const [newUser, setNewUser] = useState({
    username: "",
    displayName: "",
    password: "",
    role: "NURSE" as Role,
  });

  const createUser = useMutation({
    mutationFn: (body: typeof newUser) => api<AdminUser>("/admin/users", { method: "POST", body }),
    onSuccess: () => {
      toast.success("Usuario creado.");
      setNewUser({ username: "", displayName: "", password: "", role: "NURSE" });
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "No se pudo crear el usuario.");
    },
  });

  const toggleUserActive = useMutation({
    mutationFn: (u: AdminUser) =>
      api(`/admin/users/${u.id}`, { method: "PATCH", body: { active: !u.active } }),
    onSuccess: () => {
      toast.success("Estado de usuario actualizado.");
      void queryClient.invalidateQueries({ queryKey: ["admin", "users"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "No se pudo actualizar.");
    },
  });

  return (
    <VisionShell
      heroTitle="Panel de Administración"
      heroSubtitle="Control maestro · ESP32 · Catálogo RFID · Usuarios"
      systemPausedBanner={settings ? !settings.systemEnabled : false}
    >
      <Tabs value={activeTab} onValueChange={setActiveTab} className="space-y-4">
        <TabsList className="grid w-full max-w-xl grid-cols-3">
          <TabsTrigger value="sistema" className="text-xs sm:text-sm">
            Sistema
          </TabsTrigger>
          <TabsTrigger value="medicamentos" className="text-xs sm:text-sm">
            Fármacos ({medications.length})
          </TabsTrigger>
          <TabsTrigger value="usuarios" className="text-xs sm:text-sm">
            Usuarios ({users.length})
          </TabsTrigger>
        </TabsList>

        {/* TAB 1: Sistema y Serial */}
        <TabsContent value="sistema" className="grid grid-cols-1 gap-4 lg:grid-cols-2">
          <div className="vision-card space-y-4 p-5">
            <div>
              <h2 className="panel-title flex items-center gap-2">
                <Cpu className="size-4 text-[#0A84FF]" />
                Interruptores Maestros
              </h2>
              <p className="mt-1 text-xs text-[#F5F5F7]/55">
                Controla la integración con el ESP32 y las alertas de Telegram.
              </p>
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3.5">
              <div>
                <Label htmlFor="sys-switch" className="text-sm font-medium text-[#F5F5F7]">
                  Sistema habilitado (Integración)
                </Label>
                <p className="text-xs text-[#F5F5F7]/55">
                  Al desactivar, el ESP32 entra en pausa y se bloquean nuevas solicitudes.
                </p>
              </div>
              <Switch
                id="sys-switch"
                checked={settings?.systemEnabled ?? true}
                disabled={updateSettings.isPending}
                onCheckedChange={(checked) => updateSettings.mutate({ systemEnabled: checked })}
              />
            </div>

            <div className="flex items-center justify-between rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3.5">
              <div>
                <Label htmlFor="tg-switch" className="text-sm font-medium text-[#F5F5F7]">
                  Bot de Telegram
                </Label>
                <p className="text-xs text-[#F5F5F7]/55">
                  Habilita o silencia notificaciones y comandos vía Telegram.
                </p>
              </div>
              <Switch
                id="tg-switch"
                checked={settings?.telegramEnabled ?? true}
                disabled={updateSettings.isPending}
                onCheckedChange={(checked) => updateSettings.mutate({ telegramEnabled: checked })}
              />
            </div>
          </div>

          <div className="vision-card space-y-4 p-5">
            <div>
              <div className="flex items-center justify-between">
                <h2 className="panel-title">Conexión ESP32 / Simulador</h2>
                <Badge variant={deviceState?.connection.connected ? "default" : "secondary"}>
                  {deviceState?.connection.connected
                    ? `${deviceState.connection.mode.toUpperCase()} · ${deviceState.connection.path ?? ""}`
                    : "Desconectado"}
                </Badge>
              </div>
              <p className="mt-1 text-xs text-[#F5F5F7]/55">
                Selecciona un puerto COM físico o usa <code>SIM</code> para el simulador del backend.
              </p>
            </div>

            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <select
                value={selectedPort}
                onChange={(e) => setSelectedPort(e.target.value)}
                className="h-10 min-w-0 flex-1 rounded-full border border-[#F5F5F7]/15 bg-black/30 px-4 font-mono text-xs text-[#F5F5F7] sm:h-9"
                aria-label="Puerto serial"
              >
                <option value="SIM">SIM · Simulador software (backend)</option>
                {ports.map((p) => (
                  <option key={p.path} value={p.path}>
                    {p.path} {p.manufacturer ? `(${p.manufacturer})` : ""}
                  </option>
                ))}
              </select>
              <Button variant="console" size="sm" onClick={() => void refetchPorts()}>
                Refrescar
              </Button>
            </div>

            <div className="flex flex-wrap gap-2">
              <Button
                variant="hero"
                size="sm"
                className="flex-1 sm:flex-initial"
                disabled={connectSerial.isPending}
                onClick={() => connectSerial.mutate(selectedPort)}
              >
                <Plug className="size-3.5" />
                Conectar
              </Button>
              <Button
                variant="destructive"
                size="sm"
                className="flex-1 sm:flex-initial"
                disabled={disconnectSerial.isPending}
                onClick={() => disconnectSerial.mutate()}
              >
                <Unplug className="size-3.5" />
                Desconectar
              </Button>
            </div>

            <div className="space-y-2 border-t border-[#F5F5F7]/10 pt-3">
              <p className="font-mono text-xs text-[#F5F5F7]/55">
                Comandos y simulación en backend
              </p>
              <div className="flex flex-col gap-2 sm:flex-row sm:flex-wrap sm:items-center">
                <select
                  value={simTag}
                  onChange={(e) => setSimTag(e.target.value)}
                  className="h-10 min-w-0 flex-1 rounded-full border border-[#F5F5F7]/15 bg-black/30 px-3 font-mono text-xs text-[#F5F5F7] sm:h-9"
                  aria-label="Etiqueta RFID a simular"
                >
                  {medications.map((m) => (
                    <option key={m.id} value={m.rfidTag}>
                      {m.rfidTag} · {m.name}
                    </option>
                  ))}
                  {medications.length === 0 && <option value="D6 90 16 9E">D6 90 16 9E · Loratadina 45g (Rojo)</option>}
                </select>
                <div className="flex flex-wrap gap-2">
                  <Button
                    variant="hero"
                    size="sm"
                    className="flex-1 sm:flex-initial"
                    disabled={sendCommand.isPending}
                    onClick={() => sendCommand.mutate({ cmd: "SIMULATE", tag: simTag })}
                  >
                    <Play className="size-3.5" />
                    Simular paquete
                  </Button>
                  <Button
                    variant="console"
                    size="sm"
                    disabled={sendCommand.isPending}
                    onClick={() => sendCommand.mutate({ cmd: "PING" })}
                  >
                    PING
                  </Button>
                </div>
              </div>
            </div>
          </div>
        </TabsContent>

        {/* TAB 2: Medicamentos CRUD */}
        <TabsContent value="medicamentos" className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="vision-card p-5">
            <h2 className="panel-title flex items-center gap-2">
              <Pill className="size-4 text-[#0A84FF]" />
              {editingMedId ? "Editar medicamento" : "Nuevo medicamento"}
            </h2>
            <form onSubmit={onMedSubmit} className="mt-4 space-y-3">
              <div className="space-y-1">
                <Label htmlFor="med-name" className="text-xs text-[#F5F5F7]/75">Nombre</Label>
                <Input
                  id="med-name"
                  className="rounded-xl border-[#F5F5F7]/15 bg-black/30 text-[#F5F5F7]"
                  value={medForm.name}
                  onChange={(e) => setMedForm((p) => ({ ...p, name: e.target.value }))}
                  placeholder="Loratadina 45g (Rojo)"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="med-rfid" className="text-xs text-[#F5F5F7]/75">Tag RFID (hex con espacios)</Label>
                <Input
                  id="med-rfid"
                  className="rounded-xl border-[#F5F5F7]/15 bg-black/30 font-mono uppercase text-[#F5F5F7]"
                  value={medForm.rfidTag}
                  onChange={(e) => setMedForm((p) => ({ ...p, rfidTag: e.target.value }))}
                  placeholder="D6 90 16 9E"
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div className="space-y-1">
                  <Label htmlFor="med-t" className="text-xs text-[#F5F5F7]/75">Temp obj. (°C)</Label>
                  <Input
                    id="med-t"
                    type="number"
                    step="0.1"
                    className="rounded-xl border-[#F5F5F7]/15 bg-black/30 text-[#F5F5F7]"
                    value={medForm.targetTempC}
                    onChange={(e) => setMedForm((p) => ({ ...p, targetTempC: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="med-tt" className="text-xs text-[#F5F5F7]/75">Margen temp (±°C)</Label>
                  <Input
                    id="med-tt"
                    type="number"
                    step="0.1"
                    className="rounded-xl border-[#F5F5F7]/15 bg-black/30 text-[#F5F5F7]"
                    value={medForm.tempToleranceC}
                    onChange={(e) => setMedForm((p) => ({ ...p, tempToleranceC: e.target.value }))}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="med-room" className="text-xs text-[#F5F5F7]/75">Habitación</Label>
                  <select
                    id="med-room"
                    value={medForm.room}
                    onChange={(e) =>
                      setMedForm((p) => ({
                        ...p,
                        room: e.target.value === "2" ? "2" : "1",
                      }))
                    }
                    className="h-9 w-full rounded-xl border border-[#F5F5F7]/15 bg-black/30 px-3 text-sm text-[#F5F5F7]"
                  >
                    <option value="1">Habitación 1</option>
                    <option value="2">Habitación 2</option>
                  </select>
                </div>
                <div className="space-y-1">
                  <Label htmlFor="med-stock" className="text-xs text-[#F5F5F7]/75">Stock</Label>
                  <Input
                    id="med-stock"
                    type="number"
                    min={0}
                    className="rounded-xl border-[#F5F5F7]/15 bg-black/30 text-[#F5F5F7]"
                    value={medForm.stock}
                    onChange={(e) => setMedForm((p) => ({ ...p, stock: e.target.value }))}
                  />
                </div>
              </div>
              <div className="flex gap-2 pt-2">
                <Button
                  type="submit"
                  variant="hero"
                  className="flex-1"
                  disabled={saveMedication.isPending}
                >
                  <Plus className="size-4" />
                  {editingMedId ? "Guardar cambios" : "Crear medicamento"}
                </Button>
                {editingMedId && (
                  <Button
                    type="button"
                    variant="console"
                    onClick={() => {
                      setEditingMedId(null);
                      setMedForm(EMPTY_MED_FORM);
                    }}
                  >
                    Cancelar
                  </Button>
                )}
              </div>
            </form>
          </div>

          <div className="vision-card p-5 lg:col-span-2">
            <h2 className="panel-title">Catálogo registrado</h2>
            <div className="mt-3">
              {loadingMeds ? (
                <p className="text-sm text-[#F5F5F7]/55">Cargando medicamentos…</p>
              ) : medications.length === 0 ? (
                <p className="text-sm text-[#F5F5F7]/55">No hay medicamentos registrados.</p>
              ) : (
                <>
                  {/* Mobile cards */}
                  <div className="space-y-2.5 sm:hidden">
                    {medications.map((m) => (
                      <div
                        key={m.id}
                        className="rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3.5 text-xs"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <p className="truncate font-semibold text-[#F5F5F7]">{m.name}</p>
                            <p className="font-mono text-[11px] text-[#F5F5F7]/50">{m.rfidTag}</p>
                          </div>
                          <span className="shrink-0 font-mono text-xs font-semibold text-[#30D158]">
                            {m.available ?? m.stock}/{m.stock}
                          </span>
                        </div>
                        <p className="mt-1.5 font-mono text-[11px] text-[#F5F5F7]/75">
                          Hab. 0{m.room} · IR Hab. 0{m.room} (GPIO {m.room === 1 ? 34 : 35}) ·{" "}
                          {m.targetTempC}±{m.tempToleranceC}°C
                        </p>
                        <div className="mt-2.5 flex justify-end gap-1.5">
                          <Button
                            variant="console"
                            size="sm"
                            onClick={() => {
                              setEditingMedId(m.id);
                              setMedForm({
                                name: m.name,
                                rfidTag: m.rfidTag,
                                targetTempC: String(m.targetTempC),
                                tempToleranceC: String(m.tempToleranceC),
                                room: m.room === 2 ? "2" : "1",
                                stock: String(m.stock),
                              });
                            }}
                          >
                            <Pencil className="size-3.5" />
                            Editar
                          </Button>
                          <Button
                            variant="destructive"
                            size="sm"
                            onClick={() => deleteMedication.mutate(m.id)}
                          >
                            <Trash2 className="size-3.5" />
                            Eliminar
                          </Button>
                        </div>
                      </div>
                    ))}
                  </div>

                  {/* Tablet / Desktop table */}
                  <div className="hidden overflow-x-auto sm:block">
                    <table className="w-full text-left text-xs">
                      <thead className="border-b border-[#F5F5F7]/10 font-mono text-[#F5F5F7]/50">
                        <tr>
                          <th className="py-2 pr-3">Nombre / RFID</th>
                          <th className="py-2 pr-3">Temp</th>
                          <th className="py-2 pr-3">Hab. / Sensor IR</th>
                          <th className="py-2 pr-3">Stock</th>
                          <th className="py-2 text-right">Acciones</th>
                        </tr>
                      </thead>
                      <tbody className="divide-y divide-white/10">
                        {medications.map((m) => (
                          <tr key={m.id}>
                            <td className="py-2.5 pr-3">
                              <span className="font-semibold text-[#F5F5F7]">{m.name}</span>
                              <span className="block font-mono text-[0.68rem] text-[#F5F5F7]/50">
                                {m.rfidTag}
                              </span>
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[#F5F5F7]/85">
                              {m.targetTempC}±{m.tempToleranceC}°C
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[#F5F5F7]/85">
                              H0{m.room} · IR GPIO {m.room === 1 ? 34 : 35}
                            </td>
                            <td className="py-2.5 pr-3 font-mono text-[#F5F5F7]/85">
                              {m.available ?? m.stock}/{m.stock}
                            </td>
                            <td className="py-2.5 text-right">
                              <div className="inline-flex gap-1">
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => {
                                    setEditingMedId(m.id);
                                    setMedForm({
                                      name: m.name,
                                      rfidTag: m.rfidTag,
                                      targetTempC: String(m.targetTempC),
                                      tempToleranceC: String(m.tempToleranceC),
                                      room: m.room === 2 ? "2" : "1",
                                      stock: String(m.stock),
                                    });
                                  }}
                                  aria-label={`Editar ${m.name}`}
                                >
                                  <Pencil className="size-3.5" />
                                </Button>
                                <Button
                                  variant="ghost"
                                  size="icon"
                                  onClick={() => deleteMedication.mutate(m.id)}
                                  aria-label={`Eliminar ${m.name}`}
                                >
                                  <Trash2 className="size-3.5 text-[#FF453A]" />
                                </Button>
                              </div>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                </>
              )}
            </div>
          </div>
        </TabsContent>

        {/* TAB 3: Usuarios */}
        <TabsContent value="usuarios" className="grid grid-cols-1 gap-4 lg:grid-cols-3">
          <div className="vision-card p-5">
            <h2 className="panel-title flex items-center gap-2">
              <UserPlus className="size-4 text-[#0A84FF]" />
              Nuevo usuario
            </h2>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!newUser.username || !newUser.displayName || !newUser.password) {
                  toast.error("Completa todos los campos.");
                  return;
                }
                createUser.mutate(newUser);
              }}
              className="mt-4 space-y-3"
            >
              <div className="space-y-1">
                <Label htmlFor="u-user" className="text-xs text-[#F5F5F7]/75">Usuario</Label>
                <Input
                  id="u-user"
                  className="rounded-xl border-[#F5F5F7]/15 bg-black/30 text-[#F5F5F7]"
                  value={newUser.username}
                  onChange={(e) => setNewUser((p) => ({ ...p, username: e.target.value }))}
                  placeholder="enfermera3"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="u-name" className="text-xs text-[#F5F5F7]/75">Nombre visible</Label>
                <Input
                  id="u-name"
                  className="rounded-xl border-[#F5F5F7]/15 bg-black/30 text-[#F5F5F7]"
                  value={newUser.displayName}
                  onChange={(e) => setNewUser((p) => ({ ...p, displayName: e.target.value }))}
                  placeholder="Laura Gómez"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="u-pass" className="text-xs text-[#F5F5F7]/75">Contraseña</Label>
                <Input
                  id="u-pass"
                  type="password"
                  className="rounded-xl border-[#F5F5F7]/15 bg-black/30 text-[#F5F5F7]"
                  value={newUser.password}
                  onChange={(e) => setNewUser((p) => ({ ...p, password: e.target.value }))}
                  placeholder="••••••••"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="u-role" className="text-xs text-[#F5F5F7]/75">Rol</Label>
                <select
                  id="u-role"
                  value={newUser.role}
                  onChange={(e) =>
                    setNewUser((p) => ({
                      ...p,
                      role: e.target.value === "ADMIN" ? "ADMIN" : "NURSE",
                    }))
                  }
                  className="h-9 w-full rounded-xl border border-[#F5F5F7]/15 bg-black/30 px-3 text-sm text-[#F5F5F7]"
                >
                  <option value="NURSE">Enfermería (NURSE)</option>
                  <option value="ADMIN">Administrador (ADMIN)</option>
                </select>
              </div>
              <Button
                type="submit"
                variant="hero"
                className="w-full"
                disabled={createUser.isPending}
              >
                Crear usuario
              </Button>
            </form>
          </div>

          <div className="vision-card p-5 lg:col-span-2">
            <h2 className="panel-title flex items-center gap-2">
              <Users className="size-4 text-[#0A84FF]" />
              Usuarios del sistema
            </h2>
            <div className="mt-3">
              {loadingUsers ? (
                <p className="text-sm text-[#F5F5F7]/55">Cargando usuarios…</p>
              ) : users.length === 0 ? (
                <p className="text-sm text-[#F5F5F7]/55">No hay usuarios.</p>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full text-left text-xs">
                    <thead className="border-b border-[#F5F5F7]/10 font-mono text-[#F5F5F7]/50">
                      <tr>
                        <th className="py-2 pr-3">Usuario</th>
                        <th className="py-2 pr-3">Nombre</th>
                        <th className="py-2 pr-3">Rol</th>
                        <th className="py-2 pr-3">Estado</th>
                        <th className="py-2 text-right">Activo</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-white/10">
                      {users.map((u) => (
                        <tr key={u.id}>
                          <td className="py-2.5 pr-3 font-mono text-[#F5F5F7]/85">{u.username}</td>
                          <td className="py-2.5 pr-3 font-medium text-[#F5F5F7]">{u.displayName}</td>
                          <td className="py-2.5 pr-3">
                            <Badge variant={u.role === "ADMIN" ? "default" : "secondary"}>
                              {u.role}
                            </Badge>
                          </td>
                          <td className="py-2.5 pr-3 font-mono text-[#F5F5F7]/70">
                            {u.active ? "Activo" : "Inactivo"}
                          </td>
                          <td className="py-2.5 text-right">
                            <Switch
                              checked={u.active}
                              disabled={toggleUserActive.isPending}
                              onCheckedChange={() => toggleUserActive.mutate(u)}
                              aria-label={`Alternar estado de ${u.username}`}
                            />
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
            </div>
          </div>
        </TabsContent>
      </Tabs>
    </VisionShell>
  );
}

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { createFileRoute } from "@tanstack/react-router";
import { Building2, ClipboardList, PackagePlus, RefreshCw, XCircle } from "lucide-react";
import { useEffect, useState } from "react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import {
  api,
  ApiError,
  STATUS_LABEL,
  type Medication,
  type MedRequest,
} from "@/lib/api";
import { requireAuth } from "@/lib/auth";
import { cn } from "@/lib/utils";
import { connectLiveStream } from "@/medtrack/live/stream";
import { VisionShell } from "@/medtrack/ui/SwissShell";

export const Route = createFileRoute("/solicitudes")({
  ssr: false,
  beforeLoad: ({ context }) => requireAuth(context.queryClient),
  head: () => ({
    meta: [{ title: "Solicitudes de Enfermería · MEDTRACK 360" }],
  }),
  component: SolicitudesPage,
});

interface RoomStatusResponse {
  room: number;
  medications: Medication[];
  requests: MedRequest[];
}

function SolicitudesPage() {
  const queryClient = useQueryClient();
  const [quantities, setQuantities] = useState<Record<number, number>>({});
  const [roomsByMed, setRoomsByMed] = useState<Record<number, 1 | 2>>({});
  const [roomFilter, setRoomFilter] = useState<"all" | "1" | "2">("all");
  const [selectedRoom, setSelectedRoom] = useState<1 | 2>(1);
  const [activeTab, setActiveTab] = useState("catalogo");

  const {
    data: medications = [],
    isLoading: loadingMeds,
    isError: errorMeds,
    refetch: refetchMeds,
  } = useQuery({
    queryKey: ["medications"],
    queryFn: () => api<Medication[]>("/medications"),
  });

  const {
    data: myRequests = [],
    isLoading: loadingRequests,
    isError: errorRequests,
    refetch: refetchRequests,
  } = useQuery({
    queryKey: ["requests", "mine"],
    queryFn: () => api<MedRequest[]>("/requests?mine=true"),
  });

  const {
    data: roomStatus,
    isLoading: loadingRoom,
    isError: errorRoom,
  } = useQuery({
    queryKey: ["rooms", selectedRoom, "status"],
    queryFn: () => api<RoomStatusResponse>(`/rooms/${selectedRoom}/status`),
  });

  useEffect(() => {
    return connectLiveStream({
      onRequest: () => {
        void queryClient.invalidateQueries({ queryKey: ["requests"] });
        void queryClient.invalidateQueries({ queryKey: ["medications"] });
        void queryClient.invalidateQueries({ queryKey: ["rooms"] });
      },
      onInspection: () => {
        void queryClient.invalidateQueries({ queryKey: ["requests"] });
        void queryClient.invalidateQueries({ queryKey: ["medications"] });
        void queryClient.invalidateQueries({ queryKey: ["rooms"] });
      },
    });
  }, [queryClient]);

  const createRequest = useMutation({
    mutationFn: (payload: { medicationId: number; quantity: number; room?: 1 | 2 }) =>
      api<MedRequest>("/requests", { method: "POST", body: payload }),
    onSuccess: (created) => {
      toast.success(`Solicitud #${created.id} creada correctamente.`);
      void queryClient.invalidateQueries({ queryKey: ["medications"] });
      void queryClient.invalidateQueries({ queryKey: ["requests"] });
      void queryClient.invalidateQueries({ queryKey: ["rooms"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "No se pudo crear la solicitud.");
    },
  });

  const cancelRequest = useMutation({
    mutationFn: (id: number) => api(`/requests/${id}/cancel`, { method: "PATCH" }),
    onSuccess: () => {
      toast.success("Solicitud cancelada.");
      void queryClient.invalidateQueries({ queryKey: ["medications"] });
      void queryClient.invalidateQueries({ queryKey: ["requests"] });
      void queryClient.invalidateQueries({ queryKey: ["rooms"] });
    },
    onError: (err) => {
      toast.error(err instanceof ApiError ? err.message : "No se pudo cancelar la solicitud.");
    },
  });

  const filteredMeds = medications.filter((m) =>
    roomFilter === "all" ? true : String(m.room) === roomFilter,
  );

  const qtyOf = (id: number) => quantities[id] ?? 1;

  return (
    <VisionShell
      heroTitle="Solicitudes de Enfermería"
      heroSubtitle="Despacho por habitación · Disponibilidad en tiempo real"
    >
      <div className="flex flex-wrap items-center justify-between gap-3">
        <Tabs value={activeTab} onValueChange={setActiveTab} className="w-full space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-2.5">
            <TabsList className="grid w-full max-w-xl grid-cols-3">
              <TabsTrigger value="catalogo" className="text-xs sm:text-sm">
                Catálogo
              </TabsTrigger>
              <TabsTrigger value="habitaciones" className="text-xs sm:text-sm">
                Habitaciones
              </TabsTrigger>
              <TabsTrigger value="mias" className="text-xs sm:text-sm">
                Mías ({myRequests.length})
              </TabsTrigger>
            </TabsList>

            <Button
              variant="console"
              size="sm"
              onClick={() => {
                void refetchMeds();
                void refetchRequests();
              }}
            >
              <RefreshCw className="size-3.5" />
              Actualizar
            </Button>
          </div>

          {/* TAB 1: Catálogo */}
          <TabsContent value="catalogo" className="space-y-4">
            <div className="flex flex-wrap items-center gap-2">
              <span className="font-mono text-xs text-[#F5F5F7]/55">Filtrar habitación:</span>
              {(["all", "1", "2"] as const).map((r) => (
                <Button
                  key={r}
                  variant={roomFilter === r ? "hero" : "console"}
                  size="sm"
                  onClick={() => setRoomFilter(r)}
                >
                  {r === "all" ? "Todas" : `Habitación 0${r}`}
                </Button>
              ))}
            </div>

            {loadingMeds ? (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {[1, 2, 3].map((i) => (
                  <div key={i} className="vision-card h-48 animate-pulse" />
                ))}
              </div>
            ) : errorMeds ? (
              <div className="vision-card p-6 text-center text-sm text-[#FF453A]">
                No se pudo cargar el catálogo de medicamentos.
              </div>
            ) : filteredMeds.length === 0 ? (
              <div className="vision-card p-6 text-center text-sm text-[#F5F5F7]/55">
                No hay medicamentos disponibles para este filtro.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
                {filteredMeds.map((med) => {
                  const available = med.available ?? med.stock;
                  const q = qtyOf(med.id);
                  const targetRoom = roomsByMed[med.id] ?? med.room;
                  const outOfStock = available <= 0;
                  const stockPct = med.stock > 0 ? Math.min(100, (available / med.stock) * 100) : 0;
                  const activeReqs = myRequests.filter(
                    (r) =>
                      r.medicationId === med.id &&
                      (r.status === "PENDING" || r.status === "IN_TRANSIT"),
                  );

                  return (
                    <div key={med.id} className="vision-card flex flex-col justify-between p-5">
                      <div>
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <h3 className="truncate text-base font-semibold text-[#F5F5F7]">
                              {med.name}
                            </h3>
                            <p className="font-mono text-xs text-[#F5F5F7]/50">RFID: {med.rfidTag}</p>
                          </div>
                          <Badge
                            variant="outline"
                            className={cn(
                              "shrink-0",
                              med.room === 1
                                ? "border-[#30D158]/40 text-[#30D158]"
                                : "border-[#64D2FF]/40 text-[#64D2FF]",
                            )}
                          >
                            Hab. 0{med.room}
                          </Badge>
                        </div>

                        <div className="mt-4 space-y-2.5">
                          <div>
                            <div className="mb-1 flex justify-between font-mono text-xs">
                              <span className="text-[#F5F5F7]/55">Stock disponible</span>
                              <span className={available > 0 ? "text-[#30D158]" : "text-[#FF453A]"}>
                                {available} / {med.stock}
                              </span>
                            </div>
                            <div className="h-2 overflow-hidden rounded-full bg-[#F5F5F7]/10">
                              <div
                                className={cn(
                                  "h-full rounded-full transition-all duration-300",
                                  available > 0 ? "bg-[#30D158]" : "bg-[#FF453A]",
                                )}
                                style={{ width: `${stockPct}%` }}
                              />
                            </div>
                          </div>

                          <div className="grid grid-cols-2 gap-2 font-mono text-xs">
                            <div className="rounded-xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-2.5">
                              <span className="block text-[0.65rem] text-[#F5F5F7]/50">TEMP. OBJ.</span>
                              <strong className="text-[#F5F5F7]">
                                {med.targetTempC - med.tempToleranceC}–
                                {med.targetTempC + med.tempToleranceC} °C
                              </strong>
                            </div>
                            <div className="rounded-xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-2.5">
                              <span className="block text-[0.65rem] text-[#F5F5F7]/50">
                                CONFIRMACIÓN IR
                              </span>
                              <strong className="text-[#30D158]">
                                IR Hab. 0{med.room} (GPIO {med.room === 1 ? 34 : 35})
                              </strong>
                            </div>
                          </div>
                        </div>
                      </div>

                      <div className="mt-4 space-y-2">
                        <div className="flex items-center gap-2">
                          <select
                            value={targetRoom}
                            disabled={outOfStock || createRequest.isPending}
                            onChange={(e) =>
                              setRoomsByMed((prev) => ({
                                ...prev,
                                [med.id]: Number(e.target.value) === 2 ? 2 : 1,
                              }))
                            }
                            className="h-9 rounded-full border border-[#F5F5F7]/15 bg-black/30 px-3 font-mono text-xs text-[#F5F5F7]"
                            aria-label={`Habitación destino para ${med.name}`}
                          >
                            <option value={1}>Hab. 01</option>
                            <option value={2}>Hab. 02</option>
                          </select>
                          <Input
                            type="number"
                            min={1}
                            max={Math.max(1, available)}
                            value={q}
                            disabled={outOfStock || createRequest.isPending}
                            onChange={(e) =>
                              setQuantities((prev) => ({
                                ...prev,
                                [med.id]: Math.max(1, Number(e.target.value) || 1),
                              }))
                            }
                            className="w-16 rounded-full border-[#F5F5F7]/15 bg-black/30 text-center font-mono text-[#F5F5F7]"
                            aria-label={`Cantidad para ${med.name}`}
                          />
                          <Button
                            variant="hero"
                            className="flex-1"
                            disabled={outOfStock || q > available || createRequest.isPending}
                            onClick={() =>
                              createRequest.mutate({
                                medicationId: med.id,
                                quantity: q,
                                room: targetRoom,
                              })
                            }
                          >
                            <PackagePlus className="size-4" />
                            {outOfStock ? "Sin stock" : "Solicitar"}
                          </Button>
                        </div>

                        {activeReqs.length > 0 && (
                          <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-[#FF453A]/25 bg-[#FF453A]/10 px-3 py-2 text-xs">
                            <span className="font-mono text-[#F5F5F7]/85">
                              Pedido activo #{activeReqs[0].id} (x{activeReqs[0].quantity} · Hab 0{activeReqs[0].room}
                              {activeReqs[0].note ? ` · ${activeReqs[0].note}` : ""})
                            </span>
                            <Button
                              variant="destructive"
                              size="sm"
                              disabled={cancelRequest.isPending}
                              onClick={() => cancelRequest.mutate(activeReqs[0].id)}
                            >
                              <XCircle className="size-3.5" />
                              Cancelar solicitud
                            </Button>
                          </div>
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </TabsContent>

          {/* TAB 2: Por Habitación */}
          <TabsContent value="habitaciones" className="space-y-4">
            <div className="flex items-center gap-2">
              <Button
                variant={selectedRoom === 1 ? "hero" : "console"}
                size="sm"
                onClick={() => setSelectedRoom(1)}
              >
                <Building2 className="size-3.5" />
                Habitación 1
              </Button>
              <Button
                variant={selectedRoom === 2 ? "hero" : "console"}
                size="sm"
                onClick={() => setSelectedRoom(2)}
              >
                <Building2 className="size-3.5" />
                Habitación 2
              </Button>
            </div>

            {loadingRoom ? (
              <div className="vision-card p-6 text-sm text-[#F5F5F7]/55">
                Cargando estado de Habitación 0{selectedRoom}…
              </div>
            ) : errorRoom || !roomStatus ? (
              <div className="vision-card p-6 text-sm text-[#FF453A]">
                No se pudo consultar el estado de la Habitación 0{selectedRoom}.
              </div>
            ) : (
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <div className="vision-card p-5">
                  <h3 className="panel-title">
                    Medicamentos asignados · Habitación 0{selectedRoom}
                  </h3>
                  <div className="mt-3 space-y-2">
                    {roomStatus.medications.length === 0 ? (
                      <p className="text-sm text-[#F5F5F7]/55">
                        Sin medicamentos configurados para esta habitación.
                      </p>
                    ) : (
                      roomStatus.medications.map((m) => (
                        <div
                          key={m.id}
                          className="flex items-center justify-between rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[#F5F5F7]">{m.name}</p>
                            <p className="font-mono text-[0.68rem] text-[#F5F5F7]/50">{m.rfidTag}</p>
                          </div>
                          <span className="font-mono font-semibold text-[#30D158]">
                            Disp: {m.available ?? m.stock} / {m.stock}
                          </span>
                        </div>
                      ))
                    )}
                  </div>
                </div>

                <div className="vision-card p-5">
                  <h3 className="panel-title">
                    Solicitudes de Habitación 0{selectedRoom}
                  </h3>
                  <div className="mt-3 space-y-2">
                    {roomStatus.requests.length === 0 ? (
                      <p className="text-sm text-[#F5F5F7]/55">
                        Sin solicitudes activas para esta habitación.
                      </p>
                    ) : (
                      roomStatus.requests.map((r) => (
                        <div
                          key={r.id}
                          className="flex items-center justify-between rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 px-3.5 py-2.5 text-xs"
                        >
                          <div>
                            <p className="font-semibold text-[#F5F5F7]">
                              #{r.id} · {r.medication?.name ?? `Med #${r.medicationId}`} (x
                              {r.quantity})
                            </p>
                            <p className="font-mono text-[0.68rem] text-[#F5F5F7]/50">
                              {new Date(r.createdAt).toLocaleString("es-CO")}
                            </p>
                          </div>
                          <div className="flex items-center gap-2">
                            <Badge variant={r.status === "REVIEW" ? "destructive" : "secondary"}>
                              {STATUS_LABEL[r.status]}
                            </Badge>
                            {(r.status === "PENDING" || r.status === "IN_TRANSIT") && (
                              <Button
                                variant="destructive"
                                size="sm"
                                disabled={cancelRequest.isPending}
                                onClick={() => cancelRequest.mutate(r.id)}
                              >
                                <XCircle className="size-3.5" />
                                Cancelar
                              </Button>
                            )}
                          </div>
                        </div>
                      ))
                    )}
                  </div>
                </div>
              </div>
            )}
          </TabsContent>

          {/* TAB 3: Mis solicitudes */}
          <TabsContent value="mias">
            <div className="vision-card p-5">
              <h3 className="panel-title flex items-center gap-2">
                <ClipboardList className="size-4 text-[#0A84FF]" />
                Mis solicitudes
              </h3>
              <div className="mt-3">
                {loadingRequests ? (
                  <p className="text-sm text-[#F5F5F7]/55">Cargando tus solicitudes…</p>
                ) : errorRequests ? (
                  <p className="text-sm text-[#FF453A]">No se pudieron cargar tus solicitudes.</p>
                ) : myRequests.length === 0 ? (
                  <p className="text-sm text-[#F5F5F7]/55">Aún no has realizado solicitudes.</p>
                ) : (
                  <>
                    {/* Mobile cards */}
                    <div className="space-y-2.5 sm:hidden">
                      {myRequests.map((r) => (
                        <div
                          key={r.id}
                          className="rounded-2xl border border-[#F5F5F7]/10 bg-[#F5F5F7]/5 p-3.5 text-xs"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <p className="truncate font-semibold text-[#F5F5F7]">
                                #{r.id} · {r.medication?.name ?? `Med #${r.medicationId}`}
                              </p>
                              <p className="mt-0.5 font-mono text-[11px] text-[#F5F5F7]/55">
                                Cant: {r.quantity} · Hab. 0{r.room} ·{" "}
                                {new Date(r.createdAt).toLocaleString("es-CO")}
                              </p>
                            </div>
                            <Badge
                              variant={
                                r.status === "DELIVERED"
                                  ? "default"
                                  : r.status === "REVIEW" || r.status === "CANCELLED"
                                    ? "destructive"
                                    : "secondary"
                              }
                            >
                              {STATUS_LABEL[r.status]}
                            </Badge>
                          </div>
                          {(r.status === "PENDING" || r.status === "IN_TRANSIT") && (
                            <Button
                              variant="destructive"
                              size="sm"
                              className="mt-3 w-full"
                              disabled={cancelRequest.isPending}
                              onClick={() => cancelRequest.mutate(r.id)}
                            >
                              <XCircle className="size-3.5" />
                              Cancelar solicitud
                            </Button>
                          )}
                        </div>
                      ))}
                    </div>

                    {/* Desktop/tablet table */}
                    <div className="hidden overflow-x-auto sm:block">
                      <table className="w-full text-left text-xs">
                        <thead className="border-b border-[#F5F5F7]/10 font-mono text-[#F5F5F7]/50">
                          <tr>
                            <th className="py-2 pr-3">ID</th>
                            <th className="py-2 pr-3">Medicamento</th>
                            <th className="py-2 pr-3">Cant.</th>
                            <th className="py-2 pr-3">Hab.</th>
                            <th className="py-2 pr-3">Estado</th>
                            <th className="py-2 pr-3">Fecha</th>
                            <th className="py-2 text-right">Acción</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-white/10">
                          {myRequests.map((r) => (
                            <tr key={r.id}>
                              <td className="py-2.5 pr-3 font-mono text-[#F5F5F7]/75">#{r.id}</td>
                              <td className="py-2.5 pr-3 font-medium text-[#F5F5F7]">
                                {r.medication?.name ?? `Med #${r.medicationId}`}
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-[#F5F5F7]/85">{r.quantity}</td>
                              <td className="py-2.5 pr-3 font-mono text-[#F5F5F7]/85">H0{r.room}</td>
                              <td className="py-2.5 pr-3">
                                <Badge
                                  variant={
                                    r.status === "DELIVERED"
                                      ? "default"
                                      : r.status === "REVIEW" || r.status === "CANCELLED"
                                        ? "destructive"
                                        : "secondary"
                                  }
                                >
                                  {STATUS_LABEL[r.status]}
                                </Badge>
                              </td>
                              <td className="py-2.5 pr-3 font-mono text-[#F5F5F7]/55">
                                {new Date(r.createdAt).toLocaleString("es-CO")}
                              </td>
                              <td className="py-2.5 text-right">
                                {(r.status === "PENDING" || r.status === "IN_TRANSIT") && (
                                  <Button
                                    variant="destructive"
                                    size="sm"
                                    disabled={cancelRequest.isPending}
                                    onClick={() => cancelRequest.mutate(r.id)}
                                  >
                                    <XCircle className="size-3.5" />
                                    Cancelar
                                  </Button>
                                )}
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
        </Tabs>
      </div>
    </VisionShell>
  );
}

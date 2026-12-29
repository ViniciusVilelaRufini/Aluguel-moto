'use client';

import { useRouter } from 'next/navigation';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { api, unwrap } from '@/lib/api';
import { positionView } from '@/lib/vehicle-live';
import { commandSentMessage } from '@/lib/fleet-copy';
import { CommandDialog } from './VehicleSheet';
import { ErrorNote, Modal, PanelSkeleton, useToast } from './ui';

/**
 * Bloquear sem passar pelo mapa: lê a ficha atual (velocidade, GPS e sinal definem os avisos do diálogo) e, enviado, abre a
 * ficha da moto, onde o andamento até a confirmação aparece.
 */
export function QuickLockDialog({ vehicleId, onClose }: { vehicleId: string; onClose: () => void }) {
  const router = useRouter();
  const qc = useQueryClient();
  const toast = useToast();
  const { data: v, error } = useQuery({ queryKey: ['vehicle', vehicleId], queryFn: () => unwrap(api.GET('/vehicles/{id}', { params: { path: { id: vehicleId } } })) });
  if (!v) {
    return <Modal open title="Bloquear moto" onClose={onClose}>{error ? <ErrorNote error={error} /> : <PanelSkeleton rows={2} />}</Modal>;
  }
  const pos = positionView(v, Date.now());
  return (
    <CommandDialog type="lock" vehicle={v} mode={v.trackerControlMode} moving={!pos.stale && (v.speedKmh ?? 0) >= 3} speedUnknown={pos.stale || v.speedKmh == null}
      onClose={onClose}
      onSend={async (type, reason, extra) => {
        await unwrap(api.POST('/vehicles/{id}/commands', { params: { path: { id: vehicleId } }, body: { type, reason, ...extra } }));
        toast(commandSentMessage(type, extra, v.trackerControlMode));
        qc.invalidateQueries({ queryKey: ['vehicle-commands', vehicleId] });
        router.push(`/fleet?vehicle=${vehicleId}`);
      }} />
  );
}

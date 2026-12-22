"use client"

import { Modal } from "@/components/ui/Modal"
import { WalletOptions } from "./WalletOptions"

export default function WalletDialog({ onClose }: { onClose: () => void }) {
  return (
    <Modal
      id="woc"
      onClose={onClose}
      title="Connect wallet"
      headerClassName="!pb-2"
      backdropClassName="absolute w-full bg-[#0000006b] bottom-0 left-0 h-full flex items-center justify-center z-200"
      panelClassName="w-[400px] gap-2"
    >
      <div className="p-4">
        <WalletOptions onConnect={onClose} />
      </div>
    </Modal>
  )
}

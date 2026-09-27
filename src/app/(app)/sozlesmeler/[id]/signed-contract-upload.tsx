"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { toast } from "sonner";
import { Upload } from "lucide-react";
import { Button } from "@/components/ui/button";
import { uploadSignedContract } from "./actions";

// Mirrors the server's default 10 MB limit (MAX_FILE_SIZE_BYTES) so an oversize
// pick gets a friendly toast instead of Next's "Body exceeded" 500.
const MAX_SIGNED_CONTRACT_BYTES = 10 * 1024 * 1024;

// İmzalı Sözleşme yükleme butonu — yalnızca PDF. Her yükleme yeni bir kayıt
// ekler (öncekiler silinmez); liste sunucu tarafında (page.tsx) render edilir.
export function SignedContractUploadButton({ contractId }: { contractId: string }) {
  const router = useRouter();
  const inputRef = useRef<HTMLInputElement>(null);
  const [isUploading, setIsUploading] = useState(false);

  async function handleChange(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (inputRef.current) inputRef.current.value = "";
    if (!file) return;

    if (file.size > MAX_SIGNED_CONTRACT_BYTES) {
      toast.error("Dosya boyutu 10 MB sınırını aşıyor.");
      return;
    }

    const formData = new FormData();
    formData.set("contractId", contractId);
    formData.set("file", file);

    setIsUploading(true);
    const result = await uploadSignedContract(formData);
    setIsUploading(false);

    if (result.error) {
      toast.error(result.error);
      return;
    }
    toast.success("İmzalı sözleşme yüklendi.");
    router.refresh();
  }

  return (
    <>
      <input
        ref={inputRef}
        type="file"
        accept="application/pdf"
        onChange={handleChange}
        disabled={isUploading}
        className="hidden"
      />
      <Button
        type="button"
        variant="outline"
        size="sm"
        disabled={isUploading}
        onClick={() => inputRef.current?.click()}
      >
        <Upload className="h-4 w-4" />
        {isUploading ? "Yükleniyor..." : "İmzalı Sözleşme Yükle"}
      </Button>
    </>
  );
}

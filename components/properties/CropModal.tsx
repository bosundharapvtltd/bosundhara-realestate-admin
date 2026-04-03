"use client";

import React, { useRef, useEffect, useState } from "react";


interface CropModalProps {
  isOpen: boolean;
  imageFile: File;
  targetRatio: number;
  lockAspectRatio?: boolean;
  onCropComplete: (croppedFile: File) => void;
  onCancel: () => void;
  title?: string;
}

export default function CropModal({
  isOpen,
  imageFile,
  targetRatio,
  lockAspectRatio = true,
  onCropComplete,
  onCancel,
  title = "Crop Image",
}: CropModalProps) {
  const isWideRatio = !lockAspectRatio || targetRatio >= 1.6;
  const ratioLabel = lockAspectRatio
    ? Math.abs(targetRatio - 16 / 9) < 0.02
      ? "16:9"
      : Math.abs(targetRatio - 4 / 3) < 0.02
        ? "4:3"
        : `${targetRatio.toFixed(2)}:1`
    : "Free";

  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [imgElement, setImgElement] = useState<HTMLImageElement | null>(null);
  const [cropArea, setCropArea] = useState({ x: 0, y: 0, width: 0, height: 0 });
  const [isDragging, setIsDragging] = useState(false);
  const [dragStart, setDragStart] = useState({ x: 0, y: 0 });
  const [isResizing, setIsResizing] = useState(false);
  const [isApplying, setIsApplying] = useState(false);
  const resizeHandle = useRef<string>("");

  // Load image - properly handle cleanup and state reset
  useEffect(() => {
    if (!isOpen || !imageFile) {
      setImgElement(null);
      setCropArea({ x: 0, y: 0, width: 0, height: 0 });
      return;
    }

    let isMounted = true;
    const currentUrl = URL.createObjectURL(imageFile);

    const loadImage = async () => {
      if (!isMounted) {
        URL.revokeObjectURL(currentUrl);
        return;
      }

      const img = new window.Image();
      img.onload = () => {
        if (!isMounted) return;

        setImgElement(img);

        // Initialize crop area centered. For free mode, start with a large centered box.
        const imgRatio = img.width / img.height;
        let width = img.width;
        let height = img.height;

        if (lockAspectRatio) {
          if (imgRatio > targetRatio) {
            width = img.height * targetRatio;
          } else {
            height = img.width / targetRatio;
          }
        } else {
          width = img.width * 0.9;
          height = img.height * 0.9;
        }

        setCropArea({
          x: (img.width - width) / 2,
          y: (img.height - height) / 2,
          width,
          height,
        });
      };

      img.onerror = () => {
        if (isMounted) {
          console.error("Failed to load image");
        }
      };

      img.src = currentUrl;
    };

    loadImage();

    return () => {
      isMounted = false;
      URL.revokeObjectURL(currentUrl);
    };
  }, [isOpen, imageFile, targetRatio, lockAspectRatio]);

  // Draw crop preview with transparent image area
  useEffect(() => {

    if (!canvasRef.current || !imgElement) return;

    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    // Adapt canvas workspace by ratio so wide gallery crops get a wider working area.
    const maxCanvasWidth = isWideRatio ? 1120 : 900;
    const maxCanvasHeight = isWideRatio ? 640 : 760;
    const scale = Math.min(
      maxCanvasWidth / imgElement.width,
      maxCanvasHeight / imgElement.height,
      1
    );
    canvas.width = imgElement.width * scale;
    canvas.height = imgElement.height * scale;

    // Clear canvas
    ctx.clearRect(0, 0, canvas.width, canvas.height);

    // Draw image
    ctx.drawImage(imgElement, 0, 0, canvas.width, canvas.height);

    // Calculate scaled crop area
    const scaledCrop = {
      x: cropArea.x * scale,
      y: cropArea.y * scale,
      width: cropArea.width * scale,
      height: cropArea.height * scale,
    };

    // Draw dimmed overlay OUTSIDE crop area only (for areas to be cropped out)
    ctx.fillStyle = "rgba(0, 0, 0, 0.6)";
    
    // Top rect
    if (scaledCrop.y > 0) {
      ctx.fillRect(0, 0, canvas.width, scaledCrop.y);
    }
    
    // Bottom rect
    if (scaledCrop.y + scaledCrop.height < canvas.height) {
      ctx.fillRect(0, scaledCrop.y + scaledCrop.height, canvas.width, canvas.height - (scaledCrop.y + scaledCrop.height));
    }
    
    // Left rect
    if (scaledCrop.x > 0) {
      ctx.fillRect(0, scaledCrop.y, scaledCrop.x, scaledCrop.height);
    }
    
    // Right rect
    if (scaledCrop.x + scaledCrop.width < canvas.width) {
      ctx.fillRect(scaledCrop.x + scaledCrop.width, scaledCrop.y, canvas.width - (scaledCrop.x + scaledCrop.width), scaledCrop.height);
    }

    // Draw grid lines inside crop area (rule of thirds)
    ctx.strokeStyle = "rgba(26, 86, 219, 0.4)";
    ctx.lineWidth = 1;
    const gridCols = 3;
    const gridRows = 3;
    for (let i = 1; i < gridCols; i++) {
      const x = scaledCrop.x + (scaledCrop.width / gridCols) * i;
      ctx.beginPath();
      ctx.moveTo(x, scaledCrop.y);
      ctx.lineTo(x, scaledCrop.y + scaledCrop.height);
      ctx.stroke();
    }
    for (let i = 1; i < gridRows; i++) {
      const y = scaledCrop.y + (scaledCrop.height / gridRows) * i;
      ctx.beginPath();
      ctx.moveTo(scaledCrop.x, y);
      ctx.lineTo(scaledCrop.x + scaledCrop.width, y);
      ctx.stroke();
    }

    // Draw bright border around crop area
    ctx.strokeStyle = "#1A56DB";
    ctx.lineWidth = 2;
    ctx.strokeRect(scaledCrop.x, scaledCrop.y, scaledCrop.width, scaledCrop.height);

    // Draw resize handles
    const handleSize = 8;
    ctx.fillStyle = "#1A56DB";
    const handles = [
      [scaledCrop.x - handleSize / 2, scaledCrop.y - handleSize / 2],
      [scaledCrop.x + scaledCrop.width - handleSize / 2, scaledCrop.y - handleSize / 2],
      [scaledCrop.x - handleSize / 2, scaledCrop.y + scaledCrop.height - handleSize / 2],
      [scaledCrop.x + scaledCrop.width - handleSize / 2, scaledCrop.y + scaledCrop.height - handleSize / 2],
    ];
    handles.forEach((h) => ctx.fillRect(h[0], h[1], handleSize, handleSize));
  }, [canvasRef, imgElement, cropArea, isWideRatio]);

  const handlePointerDown = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current) return;
    canvasRef.current.setPointerCapture(e.pointerId);
    const rect = canvasRef.current.getBoundingClientRect();
    const scale = canvasRef.current.width / rect.width;
    const x = (e.clientX - rect.left) * scale;
    const y = (e.clientY - rect.top) * scale;

    const getCropArea = (scale: number) => ({
      x: cropArea.x * scale,
      y: cropArea.y * scale,
      width: cropArea.width * scale,
      height: cropArea.height * scale,
    });

    const scaled = getCropArea(scale);
    const handles = [
      [scaled.x, scaled.y],
      [scaled.x + scaled.width, scaled.y],
      [scaled.x, scaled.y + scaled.height],
      [scaled.x + scaled.width, scaled.y + scaled.height],
    ];

    const handleThreshold = 15;
    const nearHandle = handles.findIndex(
      (h) => Math.abs(x - h[0]) < handleThreshold && Math.abs(y - h[1]) < handleThreshold
    );

    if (nearHandle >= 0) {
      setIsResizing(true);
      resizeHandle.current = ["tl", "tr", "bl", "br"][nearHandle];
      setDragStart({ x, y });
    } else if (
      x > scaled.x &&
      x < scaled.x + scaled.width &&
      y > scaled.y &&
      y < scaled.y + scaled.height
    ) {
      setIsDragging(true);
      setDragStart({ x, y });
    }
  };

  const handlePointerMove = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (!canvasRef.current || (!isDragging && !isResizing)) return;

    const rect = canvasRef.current.getBoundingClientRect();
    const scale = canvasRef.current.width / rect.width;
    const x = (e.clientX - rect.left) * scale;
    const y = (e.clientY - rect.top) * scale;

    const dx = (x - dragStart.x) / scale;
    const dy = (y - dragStart.y) / scale;

    if (isDragging && imgElement) {
      // Drag crop area
      let newX = cropArea.x + dx;
      let newY = cropArea.y + dy;

      newX = Math.max(0, Math.min(newX, imgElement.width - cropArea.width));
      newY = Math.max(0, Math.min(newY, imgElement.height - cropArea.height));

      setCropArea((prev) => ({ ...prev, x: newX, y: newY }));
      setDragStart({ x, y });
    } else if (isResizing && imgElement) {
      const minSize = 100;
      const newCrop = { ...cropArea };

      if (lockAspectRatio) {
        // Resize crop area while maintaining aspect ratio
        if (resizeHandle.current.includes("r")) {
          newCrop.width = Math.max(minSize, cropArea.width + dx);
          newCrop.height = newCrop.width / targetRatio;
        }
        if (resizeHandle.current.includes("l")) {
          newCrop.x = cropArea.x + dx;
          newCrop.width = cropArea.width - dx;
          newCrop.height = newCrop.width / targetRatio;
        }
        if (resizeHandle.current.includes("b")) {
          newCrop.height = Math.max(minSize, cropArea.height + dy);
          newCrop.width = newCrop.height * targetRatio;
        }
        if (resizeHandle.current.includes("t")) {
          newCrop.y = cropArea.y + dy;
          newCrop.height = cropArea.height - dy;
          newCrop.width = newCrop.height * targetRatio;
        }

        // Constrain to image bounds
        newCrop.x = Math.max(0, Math.min(newCrop.x, imgElement.width - newCrop.width));
        newCrop.y = Math.max(0, Math.min(newCrop.y, imgElement.height - newCrop.height));
        newCrop.width = Math.min(newCrop.width, imgElement.width - newCrop.x);
        newCrop.height = Math.min(newCrop.height, imgElement.height - newCrop.y);
      } else {
        // Free resize mode: width and height can be adjusted independently.
        if (resizeHandle.current.includes("r")) {
          newCrop.width = cropArea.width + dx;
        }
        if (resizeHandle.current.includes("l")) {
          newCrop.x = cropArea.x + dx;
          newCrop.width = cropArea.width - dx;
        }
        if (resizeHandle.current.includes("b")) {
          newCrop.height = cropArea.height + dy;
        }
        if (resizeHandle.current.includes("t")) {
          newCrop.y = cropArea.y + dy;
          newCrop.height = cropArea.height - dy;
        }

        if (newCrop.width < minSize) {
          if (resizeHandle.current.includes("l")) {
            newCrop.x = cropArea.x + (cropArea.width - minSize);
          }
          newCrop.width = minSize;
        }

        if (newCrop.height < minSize) {
          if (resizeHandle.current.includes("t")) {
            newCrop.y = cropArea.y + (cropArea.height - minSize);
          }
          newCrop.height = minSize;
        }

        if (newCrop.x < 0) {
          newCrop.width += newCrop.x;
          newCrop.x = 0;
        }
        if (newCrop.y < 0) {
          newCrop.height += newCrop.y;
          newCrop.y = 0;
        }

        if (newCrop.x + newCrop.width > imgElement.width) {
          if (resizeHandle.current.includes("l")) {
            newCrop.x = imgElement.width - newCrop.width;
          } else {
            newCrop.width = imgElement.width - newCrop.x;
          }
        }
        if (newCrop.y + newCrop.height > imgElement.height) {
          if (resizeHandle.current.includes("t")) {
            newCrop.y = imgElement.height - newCrop.height;
          } else {
            newCrop.height = imgElement.height - newCrop.y;
          }
        }

        newCrop.width = Math.max(minSize, Math.min(newCrop.width, imgElement.width - newCrop.x));
        newCrop.height = Math.max(minSize, Math.min(newCrop.height, imgElement.height - newCrop.y));
      }

      setCropArea(newCrop);
      setDragStart({ x, y });
    }
  };

  const handlePointerUp = (e: React.PointerEvent<HTMLCanvasElement>) => {
    if (canvasRef.current?.hasPointerCapture(e.pointerId)) {
      canvasRef.current.releasePointerCapture(e.pointerId);
    }
    setIsDragging(false);
    setIsResizing(false);
  };

  const handleCropApply = () => {
    if (!imgElement || isApplying) return;

    setIsApplying(true);

    try {
      const canvas = document.createElement("canvas");
      canvas.width = cropArea.width;
      canvas.height = cropArea.height;

      const ctx = canvas.getContext("2d");
      if (!ctx) {
        setIsApplying(false);
        return;
      }

      ctx.drawImage(
        imgElement,
        cropArea.x,
        cropArea.y,
        cropArea.width,
        cropArea.height,
        0,
        0,
        cropArea.width,
        cropArea.height
      );

      // Use toBlob callback properly
      canvas.toBlob(
        (blob) => {
          if (blob) {
            const croppedFile = new File([blob], imageFile.name, {
              type: imageFile.type || "image/jpeg",
              lastModified: Date.now(),
            });
            setIsApplying(false);
            onCropComplete(croppedFile);
          } else {
            setIsApplying(false);
          }
        },
        imageFile.type || "image/jpeg",
        0.95
      );
    } catch (error) {
      console.error("Crop error:", error);
      setIsApplying(false);
    }
  };

  if (!isOpen) return null;

  return (
    <div className="fixed inset-0 bg-black/50 z-50 flex items-center justify-center p-4">
      <div className={`bg-white rounded-2xl shadow-2xl w-full ${isWideRatio ? 'max-w-5xl' : 'max-w-3xl'} max-h-[95vh] overflow-hidden flex flex-col`}>
        {/* Header */}
        <div className="border-b border-[#E5E7EB] px-6 py-4 bg-white shrink-0">
          <div className="flex justify-between items-center">
            <div className="flex items-center gap-3">
              <h2 className="text-lg font-bold text-[#111827]">{title}</h2>
              <span className="inline-flex items-center rounded-full bg-[#EFF6FF] text-[#1A56DB] text-[11px] font-semibold px-2.5 py-1">
                Ratio {ratioLabel}
              </span>
            </div>
            <button
              onClick={onCancel}
              className="text-[#6B7280] hover:text-[#111827] transition-colors"
            >
              ✕
            </button>
          </div>
        </div>

        {/* Canvas - Takes up maximum available space */}
        <div className="flex-1 p-6 flex justify-center items-center bg-[#F8FAFC] overflow-auto">
          <canvas
            ref={canvasRef}
            onPointerDown={handlePointerDown}
            onPointerMove={handlePointerMove}
            onPointerUp={handlePointerUp}
            onPointerCancel={handlePointerUp}
            className="border border-[#E5E7EB] rounded-xl cursor-move max-w-full max-h-full"
          />
        </div>

        {/* Info */}
        <div className="px-6 py-3 bg-[#F8FAFC] border-t border-[#E5E7EB] text-[12px] text-[#6B7280] shrink-0">
          <p>
            Drag to reposition
            {lockAspectRatio ? ` • Drag corners to resize (maintains ${ratioLabel})` : " • Drag corners to resize freely"}
            {isWideRatio ? " • Wide workspace for gallery images" : " • Balanced workspace for thumbnail images"}
          </p>
        </div>

        {/* Footer */}
        <div className="border-t border-[#E5E7EB] px-6 py-4 flex justify-end gap-3 bg-white shrink-0">
          <button
            onClick={onCancel}
            disabled={isApplying}
            className="px-6 py-2.5 border border-[#E5E7EB] text-[#111827] font-semibold rounded-full hover:bg-[#F3F4F6] transition-colors text-[13px] disabled:opacity-50 disabled:cursor-not-allowed"
          >
            Cancel
          </button>
          <button
            onClick={handleCropApply}
            disabled={isApplying}
            className="px-6 py-2.5 bg-[#1A56DB] text-white font-semibold rounded-full hover:bg-[#1546b3] transition-colors text-[13px] disabled:opacity-50 disabled:cursor-not-allowed flex items-center gap-2"
          >
            {isApplying ? (
              <>
                <div className="w-4 h-4 border-2 border-white/30 border-t-white rounded-full animate-spin" />
                Applying...
              </>
            ) : (
              "Apply Crop"
            )}
          </button>
        </div>
      </div>
    </div>
  );
}

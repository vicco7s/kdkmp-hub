import {
  computePrintRowCount,
  formatStbDateIndonesian,
  formatStbQuantity,
} from "./helpers";
import type { StbDocument, StbPrintLayout } from "./types";

type StbPrintDocumentProps = {
  doc: StbDocument;
  layout: StbPrintLayout;
  copyLabel?: string;
};

export default function StbPrintDocument({
  doc,
  layout,
  copyLabel,
}: StbPrintDocumentProps) {
  const isHalf = layout === "half2";
  const totalRows = computePrintRowCount(doc.items.length, layout);
  const emptyRowsCount = Math.max(0, totalRows - doc.items.length);

  return (
    <div className="break-inside-avoid">
      <article
        className={`relative overflow-hidden border-[1.5px] border-black bg-white text-black ${
          isHalf ? "text-[10.5px] leading-[1.3]" : "text-[12px] leading-[1.4]"
        }`}
      >
        {doc.voidedAt ? (
          <div
            aria-label="Dokumen dibatalkan"
            className="pointer-events-none absolute inset-0 z-20 flex items-center justify-center"
          >
            <span className="-rotate-24 rounded border-4 border-red-600/55 px-5 py-1.5 text-center text-2xl font-black tracking-[0.25em] text-red-600/45 uppercase sm:text-4xl">
              DIBATALKAN / VOID
            </span>
          </div>
        ) : null}

        {/* Kop Surat: Logo Agrinas (kiri) + Judul (tengah) */}
        <header
          className={`grid grid-cols-[auto_1fr] items-center border-b-[1.5px] border-black ${
            isHalf ? "gap-3 px-3 py-1.5" : "gap-6 px-5 py-3"
          }`}
        >
          <div className="flex items-center">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img
              src="/assets/logo/agrinas.png"
              alt="Agrinas Pangan Nusantara"
              className={
                isHalf
                  ? "h-9 w-auto object-contain"
                  : "h-14 w-auto object-contain"
              }
            />
          </div>
          <h1
            className={`text-center font-extrabold tracking-wide text-black uppercase ${
              isHalf ? "pr-16 text-base" : "pr-24 text-2xl"
            }`}
          >
            SURAT TERIMA BARANG
          </h1>
        </header>

        {/* Info Pengiriman 2 Kolom */}
        <section
          className={`grid grid-cols-12 border-b-[1.5px] border-black ${
            isHalf ? "gap-x-3 px-3 py-1.5" : "gap-x-6 px-5 py-2.5"
          }`}
        >
          {/* Kolom Kiri */}
          <div className="col-span-7 space-y-0.5">
            <div className="grid grid-cols-[100px_10px_1fr] items-baseline">
              <span className="font-medium">No DO</span>
              <span>:</span>
              <span className="font-semibold break-words">{doc.noDo}</span>
            </div>
            <div className="grid grid-cols-[100px_10px_1fr] items-baseline">
              <span className="font-medium">No PO</span>
              <span>:</span>
              <span className="font-semibold break-words">{doc.noPo}</span>
            </div>
            <div className="grid grid-cols-[100px_10px_1fr] items-baseline">
              <span className="font-medium">Tanggal</span>
              <span>:</span>
              <span className="font-semibold">
                {formatStbDateIndonesian(doc.receivedDate)}
              </span>
            </div>
            <div className="grid grid-cols-[100px_10px_1fr] items-baseline">
              <span className="font-medium">Pengirim Barang</span>
              <span>:</span>
              <span className="font-semibold break-words">
                {doc.senderName}
              </span>
            </div>
            <div className="grid grid-cols-[100px_10px_1fr] items-baseline">
              <span className="font-medium">Penerima Barang</span>
              <span>:</span>
              <span className="font-semibold break-words">
                {doc.receiverName}
              </span>
            </div>
          </div>

          {/* Kolom Kanan (sejajar baris Tanggal & Pengirim Barang seperti template Excel) */}
          <div className="col-span-5 space-y-0.5">
            <div aria-hidden="true" className="invisible select-none">
              &nbsp;
            </div>
            <div aria-hidden="true" className="invisible select-none">
              &nbsp;
            </div>
            <div className="grid grid-cols-[95px_10px_1fr] items-baseline">
              <span className="font-medium">Jam</span>
              <span>:</span>
              <span className="font-semibold">{doc.receivedTime}</span>
            </div>
            <div className="grid grid-cols-[95px_10px_1fr] items-baseline">
              <span className="font-medium">Alamat Pengirim</span>
              <span>:</span>
              <span className="font-semibold break-words">
                {doc.senderAddress}
              </span>
            </div>
          </div>
        </section>

        {/* Tabel Barang 7 Kolom */}
        <section>
          <table className="w-full table-fixed border-collapse">
            <thead>
              <tr className="border-b border-black bg-white text-center font-bold">
                <th
                  className={`border-r border-black ${
                    isHalf ? "w-[5%] py-1" : "w-[5%] py-1.5"
                  }`}
                >
                  No
                </th>
                <th
                  className={`border-r border-black ${
                    isHalf ? "w-[29%] py-1" : "w-[28%] py-1.5"
                  }`}
                >
                  Nama Barang
                </th>
                <th
                  className={`border-r border-black ${
                    isHalf ? "w-[20%] py-1" : "w-[21%] py-1.5"
                  }`}
                >
                  Spesifikasi
                </th>
                <th
                  className={`border-r border-black ${
                    isHalf ? "w-[8%] py-1" : "w-[8%] py-1.5"
                  }`}
                >
                  Jumlah
                </th>
                <th
                  className={`border-r border-black ${
                    isHalf ? "w-[8%] py-1" : "w-[8%] py-1.5"
                  }`}
                >
                  Satuan
                </th>
                <th
                  className={`border-r border-black ${
                    isHalf ? "w-[13%] py-1" : "w-[13%] py-1.5"
                  }`}
                >
                  Kondisi
                </th>
                <th className={isHalf ? "w-[17%] py-1" : "w-[17%] py-1.5"}>
                  Keterangan
                </th>
              </tr>
            </thead>
            <tbody>
              {doc.items.map((item, idx) => (
                <tr key={`row-${idx}`} className="border-b border-black align-top">
                  <td
                    className={`border-r border-black text-center ${
                      isHalf ? "px-1 py-0.5" : "px-2 py-1.5"
                    }`}
                  >
                    {idx + 1}.
                  </td>
                  <td
                    className={`border-r border-black break-words ${
                      isHalf ? "px-1.5 py-0.5" : "px-2.5 py-1.5"
                    }`}
                  >
                    {item.itemName}
                  </td>
                  <td
                    className={`border-r border-black break-words ${
                      isHalf ? "px-1.5 py-0.5" : "px-2.5 py-1.5"
                    }`}
                  >
                    {item.specification}
                  </td>
                  <td
                    className={`border-r border-black text-center font-medium tabular-nums ${
                      isHalf ? "px-1 py-0.5" : "px-2 py-1.5"
                    }`}
                  >
                    {formatStbQuantity(item.quantity)}
                  </td>
                  <td
                    className={`border-r border-black text-center ${
                      isHalf ? "px-1 py-0.5" : "px-2 py-1.5"
                    }`}
                  >
                    {item.unit}
                  </td>
                  <td
                    className={`border-r border-black text-center ${
                      isHalf ? "px-1 py-0.5" : "px-2 py-1.5"
                    }`}
                  >
                    {item.condition}
                  </td>
                  <td
                    className={`break-words ${
                      isHalf ? "px-1.5 py-0.5" : "px-2.5 py-1.5"
                    }`}
                  >
                    {item.notes}
                  </td>
                </tr>
              ))}
              {Array.from({ length: emptyRowsCount }).map((_, idx) => (
                <tr key={`empty-${idx}`} className="border-b border-black">
                  <td
                    className={`border-r border-black ${
                      isHalf ? "h-[19px]" : "h-[26px]"
                    }`}
                  >
                    &nbsp;
                  </td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td className="border-r border-black">&nbsp;</td>
                  <td>&nbsp;</td>
                </tr>
              ))}
            </tbody>
          </table>
        </section>

        {/* Tanda Tangan di Dalam Bingkai Bawah */}
        <footer
          className={`grid grid-cols-2 text-center ${
            isHalf ? "px-6 pt-2.5 pb-2" : "px-10 pt-5 pb-4"
          }`}
        >
          <div className="flex flex-col items-center justify-between">
            <p className="font-medium">Dibuat Oleh,</p>
            <div className={isHalf ? "h-10" : "h-16"} />
            <p className="font-semibold">
              ( {doc.createdByName || "_____________________"} )
            </p>
          </div>
          <div className="flex flex-col items-center justify-between">
            <p className="font-medium">Diterima Oleh,</p>
            <div className={isHalf ? "h-10" : "h-16"} />
            <p className="font-semibold">
              ( {doc.receivedByName || "_____________________"} )
            </p>
          </div>
        </footer>
      </article>

      {copyLabel ? (
        <p className="mt-0.5 text-right text-[8px] font-medium text-slate-600">
          {copyLabel} · {doc.stbNumber}
        </p>
      ) : null}
    </div>
  );
}

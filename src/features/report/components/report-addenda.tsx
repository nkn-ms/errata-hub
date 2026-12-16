"use client";

import { useRef, useState, type ChangeEvent, type FormEvent } from "react";
import Image from "next/image";
import { addReportAddendumAction, type Addendum } from "@/features/report/actions/add-report-addendum";
import { REPORT_LIMITS } from "@/features/report/constants/report-limits";
import { CharCounter, ErrorPanel } from "@/features/report/components/report-fields";
import { routes } from "@/constants/routes";
import {
  ADDENDUM_IMAGE_MAX_COUNT,
  REPORT_IMAGE_MAX_MB,
  REPORT_IMAGE_MAX_SOURCE_MB,
} from "@/features/report/constants/report-images";
import { selectReportImages } from "@/features/report/utils/report-image-select";
import {
  revokeSelectedImage,
  rotateSelectedImage,
  toSelectedImage,
  type RotateDirection,
  type SelectedImage,
} from "@/features/report/utils/selected-images";
import {
  ImageTile,
  RemoveImageButton,
  RotateImageButtons,
} from "@/features/report/components/report-image-tile";
import { ImageZoomPreview } from "@/features/report/components/report-image-zoom-preview";
import { Button } from "@/components/ui/button";

// ⚠️ **一覧と入力欄を1つのクライアント部品にまとめてあるのは、書きかけを失わないため。**
// 成功後に refresh() で描き直すと、再描画が**入力欄の DOM ノードごと差し替える**
// （実測: textarea に付けた目印が消える）。そのとき打っていた文字は失われる。
// なので refresh() せず、返ってきた行をこの部品の中で足す。
type Props = {
  reportId: string;
  initialAddenda: Addendum[];
  canAdd: boolean;
};

export function ReportAddenda({ reportId, initialAddenda, canAdd }: Props) {
  const [addenda, setAddenda] = useState<Addendum[]>(initialAddenda);
  const [body, setBody] = useState("");
  // 追記と一緒に送る画像。本文と同じで「追記する」を押すまでは送らない
  const [images, setImages] = useState<SelectedImage[]>([]);
  const [errors, setErrors] = useState<{ field?: string; message: string }[]>([]);
  const [submitting, setSubmitting] = useState(false);
  const [compressing, setCompressing] = useState(false);
  // 枠は投稿本体とは別で、**投稿単位**（追記1件ごとではない = constants/report-images.ts）。
  // ⚠️ 残り枚数はこの部品が持っている追記から数える。「残り何枚」をサーバーから受け取る形に
  //    すると、追記で足した分が反映されずリロードするまで減らない（実機で実際にそうなった）。
  const used =
    addenda.reduce((count, addendum) => count + addendum.images.length, 0) + images.length;
  const remaining = ADDENDUM_IMAGE_MAX_COUNT - used;
  // 追記は取り消せないので、送る前に何を送るかを見せて確かめる
  // （新規投稿の「確認する → 投稿する」と同じ形。<dialog> は ESC とフォーカス管理が付いてくる）
  const confirmRef = useRef<HTMLDialogElement>(null);

  if (addenda.length === 0 && !canAdd) return null;

  async function handleImageSelect(e: ChangeEvent<HTMLInputElement>) {
    const files = Array.from(e.target.files ?? []);
    e.target.value = ""; // 同じファイルの再選択でも change を発火させる
    setErrors([]);
    setCompressing(true);
    try {
      const selected = await selectReportImages(files, remaining);
      setErrors(selected.error ? [{ message: selected.error }] : []);
      setImages((prev) => [...prev, ...selected.accepted.map(toSelectedImage)]);
    } finally {
      setCompressing(false);
    }
  }

  // 選択時の圧縮と同じく数百ms かかるので、同じ compressing で入口（選択・追記）を塞ぐ
  async function rotateImage(index: number, direction: RotateDirection) {
    setErrors([]);
    setCompressing(true);
    try {
      const rotated = await rotateSelectedImage(images[index], direction);
      if (!rotated) {
        setErrors([{ message: "画像を回転できませんでした" }]);
        return;
      }
      setImages((prev) => prev.map((image, i) => (i === index ? rotated : image)));
    } finally {
      setCompressing(false);
    }
  }

  // 「確認する」= 検証だけして確認のダイアログを開く。ここではまだ何も送らない
  function handleConfirm(e: FormEvent) {
    e.preventDefault();
    if (!body.trim()) {
      setErrors([{ field: "addendum", message: "追記を入力してください" }]);
      return;
    }
    setErrors([]);
    confirmRef.current?.showModal();
  }

  async function handleSubmit() {
    // 先に閉じる: 失敗の知らせはページ側の ErrorPanel に出すので、ダイアログに
    // もう1つエラー表示を持たせない（同じことを2か所で言わない）
    confirmRef.current?.close();
    setSubmitting(true);
    setErrors([]);
    try {
      const result = await addReportAddendumAction(reportId, { body });
      if (result.error !== undefined) {
        setErrors([{ message: result.error }]);
        return;
      }

      // 画像は追記を作ってから、その追記に紐づけて送る（本体の証拠画像と混ぜない）。
      // ⚠️ 追記は不変なので、ここで失敗した分を後からこの追記に足すことはできない。
      //    追記自体は保存されている＝「何が起きたか」をそのまま伝えて、やり直しは別の追記に委ねる。
      const uploaded: { id: string; imageUrl: string }[] = [];
      let failedCount = 0;
      for (const { file, previewUrl } of images) {
        const formData = new FormData();
        formData.append("file", file);
        const response = await fetch(routes.api.reportImages(reportId, result.addendum.id), {
          method: "POST",
          body: formData,
        });
        if (!response.ok) {
          failedCount++;
          continue;
        }
        uploaded.push(await response.json());
        URL.revokeObjectURL(previewUrl);
      }

      setAddenda((prev) => [...prev, { ...result.addendum, images: uploaded }]);
      setBody("");
      setImages([]);
      if (failedCount > 0) {
        setErrors([
          {
            message: `追記は保存しましたが、画像${failedCount}枚は添付できませんでした。もう一度追記して添付し直してください。`,
          },
        ]);
      }
    } catch {
      setErrors([{ message: "追記に失敗しました。もう一度お試しください。" }]);
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="space-y-4">
      {/* 元の投稿と見た目で対等にはしない（後から足したものが主役になると、
          出版社が見た内容がどれか分からなくなる）。古い順に並べ、各件に日時を出す
          ＝出版社へ連絡した日の前後どちらかが読み手に分かる必要があるため。
          投稿者本人しか書けないので、誰が書いたかは出さない */}
      {addenda.length > 0 && (
        <div>
          <p className="text-xs text-gray-500 mb-2">追記</p>
          <div className="divide-y divide-gray-100 rounded-md border border-gray-200">
            {addenda.map((addendum) => (
              <div key={addendum.id} className="px-3 py-2">
                <p className="text-xs text-gray-500 tabular-nums">{addendum.createdAt}</p>
                {/* 本文は 16px（投稿本体と揃える。理由は reports/[id]/page.tsx のコメント） */}
                <p className="mt-0.5 text-base text-gray-800 whitespace-pre-wrap">{addendum.body}</p>
                {/* 画像はその追記の中に置く。ここが本体の「証拠画像」と分かれている意味 */}
                {addendum.images.length > 0 && (
                  <div className="mt-2 flex flex-wrap gap-2">
                    {addendum.images.map((image) => (
                      <a key={image.id} href={image.imageUrl} target="_blank" rel="noopener noreferrer">
                        <Image
                          src={image.imageUrl}
                          alt="追記の画像"
                          width={96}
                          height={128}
                          unoptimized
                          className="h-24 w-auto rounded border border-gray-200 object-contain bg-gray-50 hover:opacity-80 transition-opacity cursor-zoom-in"
                        />
                      </a>
                    ))}
                  </div>
                )}
              </div>
            ))}
          </div>
        </div>
      )}

      {canAdd && (
        <form onSubmit={handleConfirm} className="space-y-3 rounded-md border border-gray-200 bg-gray-50 p-4">
          <div>
            <label htmlFor="addendum" className="block text-sm font-medium text-gray-700 mb-1">
              追記する
            </label>
            <p className="text-xs text-gray-500 mb-2">
              連絡済みのため、元の内容は変更できません。補足があれば追記してください。
            </p>
            <textarea
              id="addendum"
              value={body}
              onChange={(e) => setBody(e.target.value)}
              // 送信中は入力欄も止める。ボタンだけ止めると、送信中に打った文字が
              // 成功時のクリア（setBody("")）で消える
              disabled={submitting}
              maxLength={REPORT_LIMITS.addendum}
              aria-describedby="addendum-count"
              rows={3}
              placeholder="例: ページ番号は p.141 ではなく p.142 の誤りでした"
              className="w-full border border-gray-300 rounded-md px-3 py-2 text-base focus:outline-none focus:ring-2 focus:ring-blue-500 resize-none"
            />
            <CharCounter id="addendum-count" value={body} max={REPORT_LIMITS.addendum} />
          </div>

          <div>
            <p className="block text-sm font-medium text-gray-700 mb-1">画像（任意）</p>
            {images.length > 0 && (
              <div className="mb-2 flex flex-wrap gap-3">
                {images.map(({ file, previewUrl }, index) => (
                  <ImageTile
                    key={previewUrl}
                    rotate={
                      <RotateImageButtons
                        fileName={file.name}
                        disabled={compressing || submitting}
                        onRotate={(direction) => void rotateImage(index, direction)}
                      />
                    }
                    remove={
                      <RemoveImageButton
                        label={`${file.name} を削除`}
                        onClick={() =>
                          setImages((prev) => {
                            revokeSelectedImage(prev[index]);
                            return prev.filter((_, i) => i !== index);
                          })
                        }
                      />
                    }
                  >
                    <ImageZoomPreview
                      src={previewUrl}
                      alt={file.name}
                      className="h-24 w-full rounded border border-gray-200 object-contain bg-white"
                    />
                  </ImageTile>
                ))}
              </div>
            )}
            {remaining > 0 ? (
              <>
                {/* input を隠して <label> をボタンとして見せる理由は report-form.tsx のコメント */}
                <input
                  id="addendum-images"
                  type="file"
                  accept="image/jpeg,image/png,image/webp"
                  multiple
                  onChange={handleImageSelect}
                  disabled={compressing || submitting}
                  className="peer sr-only"
                />
                <label
                  htmlFor="addendum-images"
                  className="inline-block rounded-md border border-gray-300 bg-white px-3 py-1.5 text-sm text-gray-700 hover:bg-gray-50 cursor-pointer peer-focus-visible:outline-2 peer-focus-visible:outline-offset-2 peer-focus-visible:outline-blue-600 peer-disabled:opacity-50 peer-disabled:cursor-not-allowed"
                >
                  ファイルを選択
                </label>
                <p className="mt-2 text-xs text-gray-500">
                  JPEG / PNG / WebP・1枚{REPORT_IMAGE_MAX_SOURCE_MB}MBまで（縮小後に
                  {REPORT_IMAGE_MAX_MB}MBを超えるものは添付できません）。あと{remaining}枚まで。
                </p>
              </>
            ) : (
              <p className="text-xs text-gray-500">
                追記に添付できる画像は1件の投稿につき{ADDENDUM_IMAGE_MAX_COUNT}枚までです。
              </p>
            )}
            {/* 処理中でない間も行の高さを取っておく。出すたびに行を差し込むと、下の要素が上下に揺れる */}
            <p className={`mt-2 text-xs text-gray-500 ${compressing ? "" : "invisible"}`}>
              画像を処理しています…
            </p>
          </div>

          <ErrorPanel errors={errors} />

          <div className="flex items-center justify-between gap-3">
            <p className="text-xs text-gray-500">追記した内容は取り消せません。</p>
            <Button type="submit" disabled={submitting} className="px-6 shrink-0">
              {submitting ? "追記中..." : "確認する"}
            </Button>
          </div>
        </form>
      )}

      {/* 送る直前の確認。⚠️ form の外に置く（中に入れるとボタンが submit として拾われうる）。
          出すのは**これから送るものそのもの**で、別に組み立て直さない */}
      <dialog
        ref={confirmRef}
        className="m-auto max-h-[90dvh] w-[90vw] max-w-lg rounded-lg bg-transparent p-0 backdrop:bg-black/60"
      >
        <div className="space-y-4 rounded-lg bg-white p-6">
          <h2 className="text-base font-semibold text-gray-900">この内容で追記します</h2>
          <p className="rounded-md border border-gray-200 px-3 py-2 text-base text-gray-800 whitespace-pre-wrap">
            {body}
          </p>
          {images.length > 0 && (
            <div className="flex flex-wrap gap-2">
              {images.map(({ file, previewUrl }) => (
                // eslint-disable-next-line @next/next/no-img-element
                <img
                  key={previewUrl}
                  src={previewUrl}
                  alt={file.name}
                  className="h-24 w-auto rounded border border-gray-200 object-contain bg-gray-50"
                />
              ))}
            </div>
          )}
          <p className="text-xs text-gray-500">
            追記した内容は取り消せません。元の投稿の内容は変わりません。
          </p>
          <div className="flex justify-end gap-3">
            <Button
              type="button"
              onClick={() => confirmRef.current?.close()}
              variant="secondary"
              className="px-6"
            >
              キャンセル
            </Button>
            <Button type="button" onClick={handleSubmit} disabled={submitting} className="px-6">
              {submitting ? "追記中..." : "追記する"}
            </Button>
          </div>
        </div>
      </dialog>
    </div>
  );
}

import { useState } from "react";
import {
  getListReviewsQueryKey,
  useListReviews,
  useUpdateReview,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Image, Loader2, Pencil, Star, X } from "lucide-react";
import { toast } from "sonner";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Textarea } from "@/components/ui/textarea";
import { formatDate } from "@/lib/utils";

export default function Reviews() {
  const { data: reviews, isLoading } = useListReviews();
  const updateReview = useUpdateReview();
  const queryClient = useQueryClient();
  const [editing, setEditing] = useState<{ id: number; comment: string } | null>(null);

  const refresh = () => queryClient.invalidateQueries({ queryKey: getListReviewsQueryKey() });
  const moderate = (id: number, action: "approve" | "reject") => {
    updateReview.mutate(
      { id, data: { action } },
      {
        onSuccess: (result) => {
          toast.success(result.message);
          refresh();
        },
        onError: () => toast.error("Не вдалося обробити відгук"),
      },
    );
  };

  const saveComment = () => {
    if (!editing?.comment.trim()) return;
    updateReview.mutate(
      { id: editing.id, data: { comment: editing.comment.trim() } },
      {
        onSuccess: () => {
          toast.success("Коментар оновлено");
          setEditing(null);
          refresh();
        },
        onError: () => toast.error("Не вдалося зберегти зміни"),
      },
    );
  };

  return (
    <div className="space-y-6 pb-10">
      <div>
        <h1 className="text-3xl font-extrabold tracking-tight sm:text-4xl">Відгуки</h1>
        <p className="mt-2 text-muted-foreground">Перевіряйте, редагуйте та публікуйте відгуки клієнтів.</p>
      </div>

      {isLoading ? (
        <div className="grid min-h-80 place-items-center rounded-2xl bg-card/70">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
        </div>
      ) : !reviews?.length ? (
        <div className="grid min-h-80 place-items-center rounded-2xl bg-card/70 text-muted-foreground">
          Відгуків поки немає
        </div>
      ) : (
        <div className="grid gap-4">
          {reviews.map((review) => (
            <article key={review.id} className="rounded-2xl border border-border/50 bg-card/80 p-5 shadow-sm backdrop-blur-sm transition hover:-translate-y-0.5 hover:shadow-lg">
              <div className="flex flex-wrap items-start justify-between gap-3">
                <div>
                  <div className="font-bold">{review.firstName} {review.username ? `@${review.username}` : ""}</div>
                  <div className="mt-1 text-xs text-muted-foreground">Замовлення #{review.orderId} · {formatDate(review.createdAt)}</div>
                </div>
                <Badge variant={review.status === "approved" ? "success" : review.status === "rejected" ? "destructive" : "warning"}>
                  {review.status === "approved" ? "Опубліковано" : review.status === "rejected" ? "Відхилено" : "Очікує"}
                </Badge>
              </div>
              <div className="mt-4 flex items-center gap-1 text-secondary-foreground">
                {Array.from({ length: review.rating }).map((_, index) => <Star key={index} className="h-4 w-4 fill-current" />)}
              </div>
              <p className="mt-3 whitespace-pre-wrap text-sm leading-6">{review.comment}</p>
              {review.photoFileId && (
                <div className="mt-3 inline-flex items-center gap-2 rounded-lg bg-primary/10 px-3 py-2 text-xs font-semibold text-primary">
                  <Image className="h-4 w-4" /> Фото додано до відгуку
                </div>
              )}
              <div className="mt-5 flex flex-wrap gap-2">
                {review.status === "pending" && (
                  <>
                    <Button size="sm" variant="outline" onClick={() => setEditing({ id: review.id, comment: review.comment })}>
                      <Pencil className="mr-2 h-4 w-4" /> Редагувати
                    </Button>
                    <Button size="sm" onClick={() => moderate(review.id, "approve")} disabled={updateReview.isPending}>
                      <Check className="mr-2 h-4 w-4" /> Опублікувати
                    </Button>
                    <Button size="sm" variant="destructive" onClick={() => moderate(review.id, "reject")} disabled={updateReview.isPending}>
                      <X className="mr-2 h-4 w-4" /> Відхилити
                    </Button>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Редагування відгуку</DialogTitle></DialogHeader>
          <Textarea
            rows={6}
            value={editing?.comment ?? ""}
            onChange={(event) => editing && setEditing({ ...editing, comment: event.target.value })}
          />
          <DialogFooter>
            <Button variant="outline" onClick={() => setEditing(null)}>Скасувати</Button>
            <Button onClick={saveComment} disabled={!editing?.comment.trim() || updateReview.isPending}>Зберегти</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
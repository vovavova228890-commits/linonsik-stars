import { useState } from "react";
import {
  getListReviewsQueryKey,
  useListReviews,
  useUpdateReview,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Check, Image, Loader2, Pencil, Star, X, MessageSquareText } from "lucide-react";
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
          toast.success(result.message || "Статус отзыва обновлен");
          refresh();
        },
        onError: () => toast.error("Не удалось обработать отзыв"),
      },
    );
  };

  const saveComment = () => {
    if (!editing?.comment.trim()) return;
    updateReview.mutate(
      { id: editing.id, data: { comment: editing.comment.trim() } },
      {
        onSuccess: () => {
          toast.success("Текст отзыва изменен");
          setEditing(null);
          refresh();
        },
        onError: () => toast.error("Не удалось сохранить изменения"),
      },
    );
  };

  return (
    <div className="space-y-10">
      <div className="space-y-2">
        <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">Отзывы</h1>
        <p className="text-muted-foreground font-medium text-sm sm:text-base tracking-wide">Модерация и публикация отзывов клиентов.</p>
      </div>

      {isLoading ? (
        <div className="glass-panel flex flex-col items-center justify-center min-h-[400px] rounded-2xl space-y-4">
          <Loader2 className="h-8 w-8 animate-spin text-primary" />
          <p className="font-mono text-sm uppercase tracking-widest text-muted-foreground animate-pulse">Загрузка отзывов...</p>
        </div>
      ) : !reviews?.length ? (
        <div className="glass-panel flex flex-col items-center justify-center min-h-[400px] rounded-2xl space-y-4 px-4 text-center">
          <div className="h-16 w-16 bg-white/5 rounded-full flex items-center justify-center border border-white/10">
            <MessageSquareText className="h-8 w-8 text-muted-foreground opacity-50" />
          </div>
          <h3 className="text-lg font-bold text-white">Отзывов пока нет</h3>
        </div>
      ) : (
        <div className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          {reviews.map((review) => (
            <article key={review.id} className="glass-panel rounded-2xl p-6 flex flex-col justify-between group transition-all duration-300 hover:border-white/20">
              <div>
                <div className="flex items-start justify-between gap-4 mb-4">
                  <div className="flex flex-col">
                    <span className="font-bold text-white">{review.firstName}</span>
                    {review.username && <span className="text-xs text-muted-foreground font-medium">@{review.username}</span>}
                  </div>
                  <Badge variant="outline" className={`font-medium ${review.status === "approved" ? "bg-success/10 text-success border-success/20" : review.status === "rejected" ? "bg-destructive/10 text-destructive border-destructive/20" : "bg-warning/10 text-warning border-warning/20"}`}>
                    {review.status === "approved" ? "Опубликован" : review.status === "rejected" ? "Отклонен" : "Ожидает"}
                  </Badge>
                </div>

                <div className="flex items-center gap-1 text-primary mb-3">
                  {Array.from({ length: review.rating }).map((_, index) => <Star key={index} className="h-3.5 w-3.5 fill-current" />)}
                  {review.rating < 5 && Array.from({ length: 5 - review.rating }).map((_, index) => <Star key={`empty-${index}`} className="h-3.5 w-3.5 text-white/10" />)}
                </div>

                <div className="bg-black/20 border border-white/5 rounded-xl p-4 mb-4">
                  <p className="whitespace-pre-wrap text-sm leading-relaxed text-white/90">{review.comment}</p>
                </div>

                {review.photoFileId && (
                  <div className="inline-flex items-center gap-2 rounded-lg bg-white/5 border border-white/10 px-3 py-2 text-[10px] uppercase tracking-widest font-bold text-white mb-4">
                    <Image className="h-3.5 w-3.5 text-muted-foreground" /> Фото прикреплено
                  </div>
                )}
                
                <div className="text-[10px] uppercase tracking-widest text-muted-foreground font-mono flex items-center gap-2 mb-6">
                  <span>Заказ #{review.orderId}</span>
                  <span className="h-1 w-1 bg-white/20 rounded-full" />
                  <span>{formatDate(review.createdAt)}</span>
                </div>
              </div>

              <div className="flex flex-wrap gap-2 mt-auto pt-4 border-t border-white/[0.06]">
                {review.status === "pending" && (
                  <>
                    <Button size="sm" variant="outline" className="flex-1 bg-black/40 border-white/10 text-xs font-medium h-9 hover:text-white" onClick={() => setEditing({ id: review.id, comment: review.comment })}>
                      <Pencil className="mr-1.5 h-3.5 w-3.5" /> Изменить
                    </Button>
                    <div className="flex w-full gap-2 mt-2">
                      <Button size="sm" variant="outline" className="flex-1 bg-success/5 border-success/20 text-success hover:bg-success hover:text-white text-xs h-9" onClick={() => moderate(review.id, "approve")} disabled={updateReview.isPending}>
                        <Check className="mr-1.5 h-3.5 w-3.5" /> В канал
                      </Button>
                      <Button size="sm" variant="outline" className="flex-1 bg-destructive/5 border-destructive/20 text-destructive hover:bg-destructive hover:text-white text-xs h-9" onClick={() => moderate(review.id, "reject")} disabled={updateReview.isPending}>
                        <X className="mr-1.5 h-3.5 w-3.5" /> Скрыть
                      </Button>
                    </div>
                  </>
                )}
              </div>
            </article>
          ))}
        </div>
      )}

      <Dialog open={Boolean(editing)} onOpenChange={(open) => !open && setEditing(null)}>
        <DialogContent className="bg-card/80 backdrop-blur-3xl border-white/10">
          <DialogHeader><DialogTitle className="text-xl text-white">Редактирование отзыва</DialogTitle></DialogHeader>
          <Textarea
            rows={6}
            value={editing?.comment ?? ""}
            onChange={(event) => editing && setEditing({ ...editing, comment: event.target.value })}
            className="bg-black/40 border-white/10 text-white focus-visible:ring-primary rounded-xl"
          />
          <DialogFooter className="gap-3 sm:gap-0 mt-2">
            <Button variant="ghost" onClick={() => setEditing(null)} className="text-muted-foreground hover:text-white">Отмена</Button>
            <Button onClick={saveComment} disabled={!editing?.comment.trim() || updateReview.isPending} className="bg-primary text-primary-foreground font-bold hover:bg-primary/90">Сохранить</Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
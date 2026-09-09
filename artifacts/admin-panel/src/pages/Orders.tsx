import React, { useState } from "react";
import { 
  useListOrders, 
  useUpdateOrder, 
  useGetReceiptUrl, 
  getListOrdersQueryKey 
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent } from "@/components/ui/card";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { formatMoney, formatDate } from "@/lib/utils";
import { toast } from "sonner";
import { Check, X, Copy, Image as ImageIcon, Loader2, Filter, ShoppingBag } from "lucide-react";

export default function Orders() {
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [selectedOrderId, setSelectedOrderId] = useState<number | null>(null);
  const [receiptDialogOpen, setReceiptDialogOpen] = useState(false);
  const queryClient = useQueryClient();

  const { data: ordersData, isLoading } = useListOrders({ 
    status: statusFilter === "all" ? undefined : statusFilter,
    limit: 50
  });

  const updateOrder = useUpdateOrder();
  
  const { data: receiptInfo, isLoading: receiptLoading } = useGetReceiptUrl(selectedOrderId!, {
    query: {
      enabled: selectedOrderId !== null && receiptDialogOpen,
      queryKey: ["receipt", selectedOrderId]
    }
  });

  const handleStatusChange = (id: number, status: string) => {
    updateOrder.mutate({ id, data: { status } }, {
      onSuccess: () => {
        toast.success(`Статус замовлення #${id} змінено на ${status}`);
        queryClient.setQueryData(getListOrdersQueryKey({ status: statusFilter === "all" ? undefined : statusFilter, limit: 50 }), (old: any) => {
          if (!old) return old;
          return {
            ...old,
            orders: old.orders.map((o: any) => o.id === id ? { ...o, status } : o)
          };
        });
      },
      onError: () => {
        toast.error("Помилка при оновленні статусу");
      }
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return <Badge className="bg-warning/20 text-warning hover:bg-warning/30 border-none font-semibold">Очікує</Badge>;
      case "confirmed":
        return <Badge className="bg-success/20 text-success hover:bg-success/30 border-none font-semibold">Підтверджено</Badge>;
      case "rejected":
        return <Badge className="bg-destructive/20 text-destructive hover:bg-destructive/30 border-none font-semibold">Відхилено</Badge>;
      default:
        return <Badge variant="outline">{status}</Badge>;
    }
  };

  const openReceipt = (id: number) => {
    setSelectedOrderId(id);
    setReceiptDialogOpen(true);
  };

  const copyFileId = () => {
    if (receiptInfo?.fileId) {
      navigator.clipboard.writeText(receiptInfo.fileId);
      toast.success("File ID скопійовано");
    }
  };

  return (
    <div className="space-y-8 pb-10">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">Замовлення</h1>
          <p className="text-muted-foreground mt-2 font-medium text-base sm:text-lg">Управління транзакціями та перевірка чеків.</p>
        </div>
        <div className="w-full md:w-64 flex items-center gap-2 bg-card/60 backdrop-blur-sm p-1.5 rounded-xl shadow-sm">
          <div className="pl-3 text-muted-foreground shrink-0"><Filter className="h-4 w-4" /></div>
          <Select 
            value={statusFilter} 
            onChange={(event) => setStatusFilter(event.target.value)}
            className="border-none bg-transparent font-semibold shadow-none focus:ring-0"
          >
            <option value="all">Всі статуси</option>
            <option value="pending">Очікують</option>
            <option value="confirmed">Підтверджено</option>
            <option value="rejected">Відхилено</option>
          </Select>
        </div>
      </div>

      <div className="bg-card/60 backdrop-blur-sm rounded-2xl border-none shadow-sm overflow-hidden min-h-[400px]">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-muted-foreground space-y-4">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="font-medium animate-pulse">Завантаження замовлень...</p>
          </div>
        ) : ordersData?.orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-muted-foreground space-y-4 px-4 text-center">
            <div className="h-16 w-16 bg-muted rounded-full flex items-center justify-center">
              <ShoppingBag className="h-8 w-8" />
            </div>
            <h3 className="text-xl font-bold text-foreground">Замовлень не знайдено</h3>
            <p>За вибраним фільтром немає жодної транзакції.</p>
            {statusFilter !== "all" && (
              <Button variant="outline" onClick={() => setStatusFilter("all")} className="mt-2">
                Скинути фільтр
              </Button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-border/50">
            {ordersData?.orders.map((order) => (
              <div key={order.id} className="p-4 sm:p-6 hover:bg-muted/50 transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-6 group">
                <div className="flex items-start gap-4 flex-1">
                  <div className="h-12 w-12 rounded-xl bg-primary/10 text-primary flex items-center justify-center shrink-0 font-bold shadow-inner">
                    {order.firstName ? order.firstName.charAt(0).toUpperCase() : "?"}
                  </div>
                  <div className="space-y-1">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-foreground text-lg">{order.firstName}</span>
                      {order.username && <span className="text-muted-foreground font-medium">@{order.username}</span>}
                    </div>
                    <div className="text-sm text-muted-foreground flex flex-wrap items-center gap-2">
                      <span className="font-mono text-xs bg-muted px-2 py-0.5 rounded-md font-semibold text-foreground/70">#{order.id}</span>
                      <span>•</span>
                      <span className="font-mono text-xs">{order.telegramId}</span>
                      <span>•</span>
                      <span>{formatDate(order.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-3 mt-2">
                      <div className="font-extrabold text-lg text-foreground bg-background/50 px-2.5 py-0.5 rounded-lg border border-border/50">
                        {formatMoney(order.amount)}
                      </div>
                      <div className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wider">
                        {order.stars && <span className="text-secondary-foreground bg-secondary/20 px-2 py-1 rounded-md">{order.stars} Зірок</span>}
                        <span className="text-muted-foreground bg-muted px-2 py-1 rounded-md">{order.paymentMethod === 'privat' ? 'ПриватБанк' : order.paymentMethod === 'mono' ? 'МоноБанк' : order.paymentMethod === 'abank' ? 'АБанк' : order.paymentMethod}</span>
                      </div>
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center justify-between lg:justify-end gap-6 w-full lg:w-auto pl-16 lg:pl-0">
                  <div className="flex items-center gap-3">
                    {order.receiptFileId ? (
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => openReceipt(order.id)}
                        className="bg-background shadow-sm hover:border-primary/50 hover:text-primary transition-colors font-semibold"
                      >
                        <ImageIcon className="h-4 w-4 mr-2" />
                        Чек
                      </Button>
                    ) : (
                      <span className="text-xs text-muted-foreground/50 font-medium px-3 py-1.5 rounded-md border border-dashed border-border">Немає чека</span>
                    )}
                    <div className="min-w-[100px] flex justify-end">
                      {getStatusBadge(order.status)}
                    </div>
                  </div>
                  
                  <div className="flex gap-2">
                    <Button 
                      variant="outline" 
                      size="icon"
                      className="bg-success/10 border-success/20 text-success hover:bg-success hover:text-success-foreground transition-all duration-300"
                      disabled={order.status === "confirmed" || updateOrder.isPending}
                      onClick={() => handleStatusChange(order.id, "confirmed")}
                    >
                      <Check className="h-5 w-5" />
                    </Button>
                    <Button 
                      variant="outline" 
                      size="icon"
                      className="bg-destructive/10 border-destructive/20 text-destructive hover:bg-destructive hover:text-destructive-foreground transition-all duration-300"
                      disabled={order.status === "rejected" || updateOrder.isPending}
                      onClick={() => handleStatusChange(order.id, "rejected")}
                    >
                      <X className="h-5 w-5" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={receiptDialogOpen} onOpenChange={setReceiptDialogOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle className="text-2xl font-extrabold">Чек про оплату</DialogTitle>
            <DialogDescription className="text-base">Замовлення #{selectedOrderId}</DialogDescription>
          </DialogHeader>
          
          <div className="py-8 flex flex-col items-center justify-center space-y-6">
            {receiptLoading ? (
              <div className="flex flex-col items-center gap-4">
                <Loader2 className="h-10 w-10 animate-spin text-primary" />
                <p className="font-medium text-muted-foreground animate-pulse">Отримання чека...</p>
              </div>
            ) : receiptInfo ? (
              <div className="w-full space-y-6 animate-scale-in">
                <div className="text-center p-6 bg-muted/50 border border-border/50 rounded-2xl w-full relative overflow-hidden">
                  <div className="absolute inset-0 bg-gradient-to-br from-primary/5 to-transparent pointer-events-none" />
                  <p className="text-sm font-bold text-muted-foreground uppercase tracking-widest mb-3">Telegram File ID</p>
                  <code className="text-sm bg-background border border-border/50 p-3 rounded-xl block break-all font-mono shadow-inner text-foreground">
                    {receiptInfo.fileId}
                  </code>
                </div>
                <p className="text-sm font-medium text-muted-foreground text-center px-4">
                  Цей файл знаходиться на серверах Telegram. Скопіюйте File ID щоб переглянути його через бота.
                </p>
              </div>
            ) : (
              <div className="text-center p-8 bg-destructive/5 rounded-2xl border border-destructive/10">
                <X className="h-10 w-10 text-destructive mx-auto mb-3" />
                <p className="font-bold text-destructive">Інформація про чек недоступна</p>
              </div>
            )}
          </div>

          <DialogFooter className="gap-2 sm:gap-0">
            <Button variant="ghost" onClick={() => setReceiptDialogOpen(false)} className="font-semibold">
              Закрити
            </Button>
            <Button onClick={copyFileId} disabled={!receiptInfo?.fileId} className="font-bold shadow-lg shadow-primary/20">
              <Copy className="h-4 w-4 mr-2" />
              Копіювати ID
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

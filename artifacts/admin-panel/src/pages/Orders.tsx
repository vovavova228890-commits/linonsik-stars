import React, { useState } from "react";
import { 
  useListOrders, 
  useUpdateOrder, 
  useGetReceiptUrl, 
  getListOrdersQueryKey 
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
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
        toast.success(`Статус заказа #${id} изменен на ${status}`);
        queryClient.setQueryData(getListOrdersQueryKey({ status: statusFilter === "all" ? undefined : statusFilter, limit: 50 }), (old: any) => {
          if (!old) return old;
          return {
            ...old,
            orders: old.orders.map((o: any) => o.id === id ? { ...o, status } : o)
          };
        });
      },
      onError: () => {
        toast.error("Ошибка при обновлении статуса");
      }
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return <Badge className="bg-warning/10 text-warning hover:bg-warning/20 border-warning/20 font-medium">Ожидает</Badge>;
      case "confirmed":
        return <Badge className="bg-success/10 text-success hover:bg-success/20 border-success/20 font-medium">Подтвержден</Badge>;
      case "rejected":
        return <Badge className="bg-destructive/10 text-destructive hover:bg-destructive/20 border-destructive/20 font-medium">Отклонен</Badge>;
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
      toast.success("File ID скопирован");
    }
  };

  return (
    <div className="space-y-10">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-end gap-6">
        <div className="space-y-2">
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">Заказы</h1>
          <p className="text-muted-foreground font-medium text-sm sm:text-base tracking-wide">Управление транзакциями и проверка чеков.</p>
        </div>
        <div className="w-full md:w-64 flex items-center gap-2 glass-panel p-1.5 rounded-xl">
          <div className="pl-3 text-muted-foreground shrink-0"><Filter className="h-4 w-4" /></div>
          <Select 
            value={statusFilter} 
            onChange={(event) => setStatusFilter(event.target.value)}
            className="border-none bg-transparent font-medium shadow-none focus:ring-0 text-white"
          >
            <option value="all">Все статусы</option>
            <option value="pending">Ожидают</option>
            <option value="confirmed">Подтверждены</option>
            <option value="rejected">Отклонены</option>
          </Select>
        </div>
      </div>

      <div className="glass-panel rounded-2xl overflow-hidden min-h-[400px]">
        {isLoading ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-muted-foreground space-y-4">
            <Loader2 className="h-8 w-8 animate-spin text-primary" />
            <p className="font-mono text-sm uppercase tracking-widest animate-pulse">Загрузка данных...</p>
          </div>
        ) : ordersData?.orders.length === 0 ? (
          <div className="flex flex-col items-center justify-center h-[400px] text-muted-foreground space-y-4 px-4 text-center">
            <div className="h-16 w-16 bg-white/5 rounded-full flex items-center justify-center border border-white/10">
              <ShoppingBag className="h-8 w-8 opacity-50" />
            </div>
            <h3 className="text-lg font-bold text-white">Заказов не найдено</h3>
            <p className="text-sm">По выбранному фильтру нет ни одной транзакции.</p>
            {statusFilter !== "all" && (
              <Button variant="outline" onClick={() => setStatusFilter("all")} className="mt-4 border-white/10 hover:bg-white/5 text-white">
                Сбросить фильтр
              </Button>
            )}
          </div>
        ) : (
          <div className="divide-y divide-white/[0.06]">
            {ordersData?.orders.map((order) => (
              <div key={order.id} className="p-3 min-[380px]:p-4 sm:p-6 hover:bg-white/[0.02] transition-colors flex flex-col lg:flex-row lg:items-center justify-between gap-5 lg:gap-6 group">
                <div className="flex items-start gap-5 flex-1">
                  <div className="h-12 w-12 rounded-xl bg-white/5 border border-white/10 text-muted-foreground flex items-center justify-center shrink-0 font-bold">
                    {order.firstName ? order.firstName.charAt(0).toUpperCase() : "?"}
                  </div>
                  <div className="space-y-1.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <span className="font-bold text-white text-base">{order.firstName}</span>
                      {order.username && <span className="text-muted-foreground font-medium text-xs">@{order.username}</span>}
                    </div>
                    <div className="text-xs text-muted-foreground flex flex-wrap items-center gap-3">
                      <span className="font-mono bg-black/40 px-2 py-0.5 rounded border border-white/5 font-medium text-white/80">#{order.id}</span>
                      <span className="font-mono text-[10px] uppercase tracking-widest">{order.telegramId}</span>
                      <span className="h-1 w-1 rounded-full bg-white/20" />
                      <span className="font-mono">{formatDate(order.createdAt)}</span>
                    </div>
                    <div className="flex items-center gap-3 mt-3">
                      <div className="font-bold text-base text-white bg-white/5 px-2.5 py-0.5 rounded border border-white/10">
                        {formatMoney(order.amount)}
                      </div>
                      <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-wider">
                        {order.stars && <span className="text-primary bg-primary/10 border border-primary/20 px-2 py-1 rounded">{order.stars} Звезд</span>}
                        <span className="text-muted-foreground bg-white/5 border border-white/10 px-2 py-1 rounded">{order.paymentMethod === 'privat' ? 'ПриватБанк' : order.paymentMethod === 'mono' ? 'МоноБанк' : order.paymentMethod === 'abank' ? 'АБанк' : order.paymentMethod}</span>
                      </div>
                    </div>
                  </div>
                </div>
                
                <div className="flex flex-col min-[420px]:flex-row min-[420px]:items-center justify-between lg:justify-end gap-3 lg:gap-6 w-full lg:w-auto sm:pl-16 lg:pl-0">
                  <div className="flex flex-wrap items-center gap-3 sm:gap-4">
                    {order.receiptFileId ? (
                      <Button 
                        variant="outline" 
                        size="sm" 
                        onClick={() => openReceipt(order.id)}
                        className="bg-black/40 border-white/10 hover:border-primary/50 hover:text-primary transition-colors font-medium text-xs h-8"
                      >
                        <ImageIcon className="h-3.5 w-3.5 mr-2" />
                        Чек
                      </Button>
                    ) : (
                      <span className="text-[10px] uppercase tracking-widest text-muted-foreground/50 font-bold px-3 py-1.5 rounded border border-dashed border-white/10">Нет чека</span>
                    )}
                    <div className="min-w-[100px] flex justify-end">
                      {getStatusBadge(order.status)}
                    </div>
                  </div>
                  
                  <div className="flex gap-2">
                    <Button 
                      variant="outline" 
                      size="icon"
                      className="h-9 w-9 bg-success/5 border-success/20 text-success hover:bg-success hover:text-white transition-all duration-300"
                      disabled={order.status === "confirmed" || updateOrder.isPending}
                      onClick={() => handleStatusChange(order.id, "confirmed")}
                    >
                      <Check className="h-4 w-4" />
                    </Button>
                    <Button 
                      variant="outline" 
                      size="icon"
                      className="h-9 w-9 bg-destructive/5 border-destructive/20 text-destructive hover:bg-destructive hover:text-white transition-all duration-300"
                      disabled={order.status === "rejected" || updateOrder.isPending}
                      onClick={() => handleStatusChange(order.id, "rejected")}
                    >
                      <X className="h-4 w-4" />
                    </Button>
                  </div>
                </div>
              </div>
            ))}
          </div>
        )}
      </div>

      <Dialog open={receiptDialogOpen} onOpenChange={setReceiptDialogOpen}>
        <DialogContent className="sm:max-w-md bg-card/80 backdrop-blur-3xl border-white/10">
          <DialogHeader>
            <DialogTitle className="text-xl font-bold text-white">Чек об оплате</DialogTitle>
            <DialogDescription className="text-sm font-mono mt-1">Заказ #{selectedOrderId}</DialogDescription>
          </DialogHeader>
          
          <div className="py-8 flex flex-col items-center justify-center space-y-6">
            {receiptLoading ? (
              <div className="flex flex-col items-center gap-4">
                <Loader2 className="h-8 w-8 animate-spin text-primary" />
                <p className="font-mono text-xs text-muted-foreground uppercase tracking-widest animate-pulse">Запрос чека...</p>
              </div>
            ) : receiptInfo ? (
              <div className="w-full space-y-6 animate-scale-in">
                <div className="text-center p-6 bg-black/40 border border-white/10 rounded-xl w-full relative overflow-hidden">
                  <p className="text-[10px] font-bold text-muted-foreground uppercase tracking-widest mb-3">Telegram File ID</p>
                  <code className="text-xs bg-white/5 border border-white/10 p-3 rounded-lg block break-all font-mono text-white">
                    {receiptInfo.fileId}
                  </code>
                </div>
                <p className="text-xs font-medium text-muted-foreground text-center px-4 leading-relaxed">
                  Файл находится на серверах Telegram. Скопируйте File ID, чтобы просмотреть его через бота.
                </p>
              </div>
            ) : (
              <div className="text-center p-8 bg-destructive/10 rounded-xl border border-destructive/20">
                <X className="h-8 w-8 text-destructive mx-auto mb-3" />
                <p className="font-medium text-sm text-destructive">Информация о чеке недоступна</p>
              </div>
            )}
          </div>

          <DialogFooter className="gap-3 sm:gap-0">
            <Button variant="ghost" onClick={() => setReceiptDialogOpen(false)} className="text-muted-foreground hover:text-white">
              Закрыть
            </Button>
            <Button onClick={copyFileId} disabled={!receiptInfo?.fileId} className="bg-primary text-primary-foreground font-bold hover:bg-primary/90">
              <Copy className="h-4 w-4 mr-2" />
              Копировать ID
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}
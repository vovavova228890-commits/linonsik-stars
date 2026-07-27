import React, { useState } from "react";
import { 
  useListOrders, 
  useUpdateOrder, 
  useGetReceiptUrl, 
  getListOrdersQueryKey 
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogHeader, DialogTitle, DialogFooter, DialogDescription } from "@/components/ui/dialog";
import { Select } from "@/components/ui/select";
import { formatMoney, formatDate } from "@/lib/utils";
import { toast } from "sonner";
import { Check, X, Copy, Image as ImageIcon, Loader2 } from "lucide-react";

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
        queryClient.invalidateQueries({ queryKey: getListOrdersQueryKey() });
      },
      onError: (err) => {
        toast.error("Помилка при оновленні статусу");
      }
    });
  };

  const getStatusBadge = (status: string) => {
    switch (status) {
      case "pending":
        return <Badge variant="warning">Очікує</Badge>;
      case "confirmed":
        return <Badge variant="success">Підтверджено</Badge>;
      case "rejected":
        return <Badge variant="destructive">Відхилено</Badge>;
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
    <div className="space-y-6">
      <div className="flex flex-col md:flex-row justify-between items-start md:items-center gap-4">
        <div>
          <h1 className="text-3xl font-bold tracking-tight">Замовлення</h1>
          <p className="text-muted-foreground mt-1">Управління замовленнями користувачів.</p>
        </div>
        <div className="w-full md:w-64">
          <Select 
            value={statusFilter} 
            onChange={(e) => setStatusFilter(e.target.value)}
          >
            <option value="all">Всі статуси</option>
            <option value="pending">Очікують</option>
            <option value="confirmed">Підтверджено</option>
            <option value="rejected">Відхилено</option>
          </Select>
        </div>
      </div>

      <Card>
        <CardContent className="p-0">
          <Table>
            <TableHeader>
              <TableRow>
                <TableHead>ID</TableHead>
                <TableHead>Користувач</TableHead>
                <TableHead>Деталі</TableHead>
                <TableHead>Чек</TableHead>
                <TableHead>Статус</TableHead>
                <TableHead className="text-right">Дії</TableHead>
              </TableRow>
            </TableHeader>
            <TableBody>
              {isLoading ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8">
                    <Loader2 className="h-6 w-6 animate-spin mx-auto text-muted-foreground" />
                  </TableCell>
                </TableRow>
              ) : ordersData?.orders.length === 0 ? (
                <TableRow>
                  <TableCell colSpan={6} className="text-center py-8 text-muted-foreground">
                    Замовлень не знайдено
                  </TableCell>
                </TableRow>
              ) : (
                ordersData?.orders.map((order) => (
                  <TableRow key={order.id}>
                    <TableCell className="font-mono">#{order.id}</TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-medium">{order.firstName}</span>
                        {order.username && <span className="text-xs text-muted-foreground">@{order.username}</span>}
                        <span className="text-xs text-muted-foreground font-mono">{order.telegramId}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      <div className="flex flex-col">
                        <span className="font-mono font-medium">{formatMoney(order.amount)}</span>
                        <div className="text-xs flex gap-2">
                          <span className="text-primary">{order.stars} ⭐</span>
                          <span className="text-muted-foreground">{order.paymentMethod === 'privat' ? '🍎 Приват' : '🐱 Моно'}</span>
                        </div>
                        <span className="text-xs text-muted-foreground mt-1">{formatDate(order.createdAt)}</span>
                      </div>
                    </TableCell>
                    <TableCell>
                      {order.receiptFileId ? (
                        <Button variant="outline" size="sm" onClick={() => openReceipt(order.id)}>
                          <ImageIcon className="h-4 w-4 mr-2" />
                          Чек
                        </Button>
                      ) : (
                        <span className="text-xs text-muted-foreground">Немає</span>
                      )}
                    </TableCell>
                    <TableCell>{getStatusBadge(order.status)}</TableCell>
                    <TableCell className="text-right">
                      <div className="flex justify-end gap-2">
                        <Button 
                          variant="success" 
                          size="icon"
                          disabled={order.status === "confirmed" || updateOrder.isPending}
                          onClick={() => handleStatusChange(order.id, "confirmed")}
                        >
                          <Check className="h-4 w-4" />
                        </Button>
                        <Button 
                          variant="destructive" 
                          size="icon"
                          disabled={order.status === "rejected" || updateOrder.isPending}
                          onClick={() => handleStatusChange(order.id, "rejected")}
                        >
                          <X className="h-4 w-4" />
                        </Button>
                      </div>
                    </TableCell>
                  </TableRow>
                ))
              )}
            </TableBody>
          </Table>
        </CardContent>
      </Card>

      <Dialog open={receiptDialogOpen} onOpenChange={setReceiptDialogOpen}>
        <DialogContent>
          <DialogHeader>
            <DialogTitle>Чек про оплату</DialogTitle>
            <DialogDescription>Замовлення #{selectedOrderId}</DialogDescription>
          </DialogHeader>
          
          <div className="py-6 flex flex-col items-center justify-center space-y-4">
            {receiptLoading ? (
              <Loader2 className="h-8 w-8 animate-spin text-primary" />
            ) : receiptInfo ? (
              <>
                <div className="text-center p-4 bg-muted rounded-md w-full">
                  <p className="text-sm text-muted-foreground mb-2">Telegram File ID</p>
                  <code className="text-xs bg-background p-2 rounded block break-all font-mono">
                    {receiptInfo.fileId}
                  </code>
                </div>
                <p className="text-sm text-muted-foreground text-center">
                  Цей файл знаходиться на серверах Telegram. Скопіюйте File ID щоб переглянути його через бота.
                </p>
              </>
            ) : (
              <p className="text-muted-foreground">Інформація про чек недоступна</p>
            )}
          </div>

          <DialogFooter>
            <Button variant="outline" onClick={() => setReceiptDialogOpen(false)}>
              Закрити
            </Button>
            <Button onClick={copyFileId} disabled={!receiptInfo?.fileId}>
              <Copy className="h-4 w-4 mr-2" />
              Копіювати File ID
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  );
}

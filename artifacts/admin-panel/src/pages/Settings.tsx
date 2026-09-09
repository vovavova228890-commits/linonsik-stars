import React, { useEffect, useState, useRef } from "react";
import {
  useGetSettings,
  useUpdateSettings,
  getGetSettingsQueryKey,
  useListCustomButtons,
  useCreateCustomButton,
  useDeleteCustomButton,
  getListCustomButtonsQueryKey,
} from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, Save, Info, Trash2, Plus, CreditCard, Star, MessageSquare, LayoutGrid } from "lucide-react";

export default function Settings() {
  const queryClient = useQueryClient();
  const { data: settings, isLoading } = useGetSettings();
  const updateSettings = useUpdateSettings();
  const { data: customButtons = [] } = useListCustomButtons();
  const createCustomButton = useCreateCustomButton();
  const deleteCustomButton = useDeleteCustomButton();
  const [customButtonLabel, setCustomButtonLabel] = useState("");
  const [customButtonResponse, setCustomButtonResponse] = useState("");
  const [customButtonSortOrder, setCustomButtonSortOrder] = useState("0");

  const [formData, setFormData] = useState({
    starsRate: "",
    sellRate: "",
    privatCard: "",
    monoCard: "",
    paymentRecipient: "",
    abankCard: "",
    reviewChannelId: "",
    premiumPrice1: "",
    premiumPrice3: "",
    premiumPrice6: "",
    premiumPrice12: "",
  });

  const initialized = useRef(false);

  useEffect(() => {
    if (settings && !initialized.current) {
      setFormData({
        starsRate: (settings as any).starsRate?.toString() ?? "",
        sellRate: (settings as any).sellRate?.toString() ?? "",
        privatCard: (settings as any).privatCard ?? "",
        monoCard: (settings as any).monoCard ?? "",
        abankCard: (settings as any).abankCard ?? "",
        paymentRecipient: (settings as any).paymentRecipient ?? "",
        reviewChannelId: (settings as any).reviewChannelId ?? "",
        premiumPrice1: (settings as any).premiumPrice1 ?? "0",
        premiumPrice3: (settings as any).premiumPrice3 ?? "0",
        premiumPrice6: (settings as any).premiumPrice6 ?? "0",
        premiumPrice12: (settings as any).premiumPrice12 ?? "0",
      });
      initialized.current = true;
    }
  }, [settings]);

  const handleChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const { name, value } = e.target;
    setFormData((prev) => ({ ...prev, [name]: value }));
  };

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();

    updateSettings.mutate(
      {
        data: {
          starsRate: parseFloat(formData.starsRate),
          sellRate: parseFloat(formData.sellRate),
          privatCard: formData.privatCard,
          monoCard: formData.monoCard,
          abankCard: formData.abankCard,
          paymentRecipient: formData.paymentRecipient,
          reviewChannelId: formData.reviewChannelId,
          premiumPrice1: formData.premiumPrice1,
          premiumPrice3: formData.premiumPrice3,
          premiumPrice6: formData.premiumPrice6,
          premiumPrice12: formData.premiumPrice12,
        } as any,
      },
      {
        onSuccess: () => {
          toast.success("Налаштування збережено");
          queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
        },
        onError: () => {
          toast.error("Помилка при збереженні налаштувань");
        },
      }
    );
  };

  const handleAddCustomButton = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customButtonLabel.trim() || !customButtonResponse.trim()) {
      toast.error("Вкажіть назву кнопки та відповідь бота");
      return;
    }
    createCustomButton.mutate(
      {
        data: {
          label: customButtonLabel.trim(),
          response: customButtonResponse,
          sortOrder: Math.max(0, parseInt(customButtonSortOrder, 10) || 0),
        },
      },
      {
        onSuccess: () => {
          setCustomButtonLabel("");
          setCustomButtonResponse("");
          setCustomButtonSortOrder("0");
          toast.success("Кнопку додано до меню бота");
          queryClient.invalidateQueries({ queryKey: getListCustomButtonsQueryKey() });
        },
        onError: () => toast.error("Не вдалося додати кнопку"),
      },
    );
  };

  const handleDeleteCustomButton = (id: number) => {
    deleteCustomButton.mutate(
      { id },
      {
        onSuccess: () => {
          toast.success("Кнопку видалено");
          queryClient.invalidateQueries({ queryKey: getListCustomButtonsQueryKey() });
        },
        onError: () => toast.error("Не вдалося видалити кнопку"),
      },
    );
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center h-[60vh] space-y-4">
        <Loader2 className="h-10 w-10 animate-spin text-primary" />
        <p className="font-medium text-muted-foreground animate-pulse">Завантаження налаштувань...</p>
      </div>
    );
  }

  return (
    <div className="space-y-8 pb-10 max-w-4xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-4">
        <div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-foreground">Налаштування</h1>
          <p className="text-muted-foreground mt-2 font-medium text-base sm:text-lg">Глобальні параметри бота та реквізити.</p>
        </div>
        <Button onClick={handleSubmit} size="lg" disabled={updateSettings.isPending} className="w-full sm:w-auto font-bold shadow-lg shadow-primary/20">
          {updateSettings.isPending ? (
            <Loader2 className="h-5 w-5 mr-2 animate-spin" />
          ) : (
            <Save className="h-5 w-5 mr-2" />
          )}
          Зберегти всі зміни
        </Button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        {/* Rates */}
        <Card className="border-none shadow-sm bg-card/60 backdrop-blur-sm overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border/50 pb-4">
            <CardTitle className="flex items-center gap-2 text-xl">
              <Star className="h-5 w-5 text-secondary-foreground" />
              Курси та Тарифи
            </CardTitle>
            <CardDescription className="text-sm">Встановіть курс продажу та купівлі зірок (в грн за одиницю).</CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
              <div className="space-y-3">
                <Label htmlFor="starsRate" className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Курс продажу (грн)</Label>
                <div className="relative">
                  <Input
                    id="starsRate"
                    name="starsRate"
                    type="number"
                    step="0.01"
                    value={formData.starsRate}
                    onChange={handleChange}
                    required
                    className="h-12 text-lg font-mono font-bold shadow-inner bg-background border-border/50"
                  />
                  <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-muted-foreground font-bold">
                    ₴
                  </div>
                </div>
              </div>
              <div className="space-y-3">
                <Label htmlFor="sellRate" className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Курс скупки (грн)</Label>
                <div className="relative">
                  <Input
                    id="sellRate"
                    name="sellRate"
                    type="number"
                    step="0.01"
                    value={formData.sellRate}
                    onChange={handleChange}
                    required
                    className="h-12 text-lg font-mono font-bold shadow-inner bg-background border-border/50"
                  />
                  <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-muted-foreground font-bold">
                    ₴
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Payment cards */}
        <Card className="border-none shadow-sm bg-card/60 backdrop-blur-sm overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border/50 pb-4">
            <CardTitle className="flex items-center gap-2 text-xl">
              <CreditCard className="h-5 w-5 text-primary" />
              Реквізити для оплати
            </CardTitle>
            <CardDescription className="text-sm">Картки, які будуть показані користувачам при оформленні замовлення.</CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-6">
            <div className="space-y-3">
              <Label htmlFor="privatCard" className="text-sm font-bold uppercase tracking-wider text-muted-foreground">ПриватБанк</Label>
              <Input
                id="privatCard"
                name="privatCard"
                value={formData.privatCard}
                onChange={handleChange}
                className="h-12 font-mono text-lg shadow-inner bg-background border-border/50"
                placeholder="4149 6090 0000 0000"
              />
            </div>
            <div className="space-y-3">
              <Label htmlFor="monoCard" className="text-sm font-bold uppercase tracking-wider text-muted-foreground">МоноБанк</Label>
              <Input
                id="monoCard"
                name="monoCard"
                value={formData.monoCard}
                onChange={handleChange}
                className="h-12 font-mono text-lg shadow-inner bg-background border-border/50"
                placeholder="5375 4141 0000 0000"
              />
            </div>
            <div className="space-y-3">
              <Label htmlFor="abankCard" className="text-sm font-bold uppercase tracking-wider text-muted-foreground">АБанк</Label>
              <Input
                id="abankCard"
                name="abankCard"
                value={formData.abankCard}
                onChange={handleChange}
                className="h-12 font-mono text-lg shadow-inner bg-background border-border/50"
                placeholder="Залиште порожнім, щоб приховати кнопку"
              />
            </div>
            <div className="pt-4 border-t border-border/50 space-y-3">
              <Label htmlFor="paymentRecipient" className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Отримувач (ПІБ)</Label>
              <Input
                id="paymentRecipient"
                name="paymentRecipient"
                value={formData.paymentRecipient}
                onChange={handleChange}
                className="h-12 text-lg shadow-inner bg-background border-border/50 font-bold"
                placeholder="Іваненко Іван Іванович"
              />
            </div>
          </CardContent>
        </Card>

        {/* Premium prices */}
        <Card className="border-none shadow-sm bg-card/60 backdrop-blur-sm overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border/50 pb-4">
            <CardTitle className="flex items-center gap-2 text-xl">
              <Star className="h-5 w-5 text-primary" />
              Ціни Telegram Premium
            </CardTitle>
            <CardDescription className="text-sm">Вкажіть ціну у гривнях для кожного терміну підписки. Значення 0 = не показувати.</CardDescription>
          </CardHeader>
          <CardContent className="p-6">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-6">
              {[
                { id: "1", label: "1 місяць" },
                { id: "3", label: "3 місяці" },
                { id: "6", label: "6 місяців" },
                { id: "12", label: "12 місяців" }
              ].map((term) => (
                <div key={term.id} className="space-y-3">
                  <Label htmlFor={`premiumPrice${term.id}`} className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{term.label}</Label>
                  <div className="relative">
                    <Input
                      id={`premiumPrice${term.id}`}
                      name={`premiumPrice${term.id}`}
                      type="number"
                      step="1"
                      min="0"
                      value={(formData as any)[`premiumPrice${term.id}`]}
                      onChange={handleChange}
                      placeholder="0"
                      className="h-12 font-mono font-bold shadow-inner bg-background border-border/50 text-center"
                    />
                  </div>
                </div>
              ))}
            </div>
          </CardContent>
        </Card>

        {/* Review channel */}
        <Card className="border-none shadow-sm bg-card/60 backdrop-blur-sm overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border/50 pb-4">
            <CardTitle className="flex items-center gap-2 text-xl">
              <MessageSquare className="h-5 w-5 text-primary" />
              Канал відгуків
            </CardTitle>
            <CardDescription className="text-sm">
              Бот публікуватиме відгуки користувачів у цей канал автоматично.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-6">
            <div className="space-y-3">
              <Label htmlFor="reviewChannelId" className="text-sm font-bold uppercase tracking-wider text-muted-foreground">Username або ID каналу</Label>
              <Input
                id="reviewChannelId"
                name="reviewChannelId"
                value={formData.reviewChannelId}
                onChange={handleChange}
                placeholder="@myreviews або -1001234567890"
                className="h-12 font-mono text-lg shadow-inner bg-background border-border/50"
              />
            </div>
            <div className="flex items-start gap-3 rounded-xl border border-primary/20 bg-primary/5 p-4 text-sm">
              <Info className="h-5 w-5 mt-0.5 shrink-0 text-primary" />
              <div className="space-y-2">
                <p className="font-extrabold text-foreground">Як налаштувати:</p>
                <ol className="list-decimal list-inside space-y-1.5 text-muted-foreground font-medium">
                  <li>Додайте бота до каналу як учасника</li>
                  <li>Зробіть бота адміністратором каналу</li>
                  <li>Дозвольте боту <strong className="text-foreground">«Публікувати повідомлення»</strong></li>
                  <li>Вкажіть <code className="font-mono bg-background/50 px-1.5 py-0.5 rounded border border-border/50 text-foreground">@username</code> каналу вище і збережіть</li>
                </ol>
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Custom bot menu buttons */}
        <Card className="border-none shadow-sm bg-card/60 backdrop-blur-sm overflow-hidden">
          <CardHeader className="bg-muted/30 border-b border-border/50 pb-4">
            <CardTitle className="flex items-center gap-2 text-xl">
              <LayoutGrid className="h-5 w-5 text-primary" />
              Додаткові кнопки бота
            </CardTitle>
            <CardDescription className="text-sm">
              Створіть кнопку в головному меню та вкажіть, який текст бот має надіслати у відповідь.
            </CardDescription>
          </CardHeader>
          <CardContent className="p-6 space-y-8">
            <div className="bg-background rounded-xl p-4 border border-border/50 shadow-sm space-y-4">
              <h3 className="font-bold text-sm uppercase tracking-wider text-muted-foreground mb-4">Створити нову кнопку</h3>
              <div className="grid gap-4 md:grid-cols-[1fr_1.5fr_100px_auto] items-end">
                <div className="space-y-2">
                  <Label htmlFor="customButtonLabel" className="text-xs font-bold">Назва кнопки</Label>
                  <Input
                    id="customButtonLabel"
                    value={customButtonLabel}
                    onChange={(e) => setCustomButtonLabel(e.target.value)}
                    placeholder="Купити Premium"
                    maxLength={64}
                    className="h-10"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="customButtonResponse" className="text-xs font-bold">Відповідь бота</Label>
                  <Input
                    id="customButtonResponse"
                    value={customButtonResponse}
                    onChange={(e) => setCustomButtonResponse(e.target.value)}
                    placeholder="Напишіть текст відповіді..."
                    maxLength={4000}
                    className="h-10"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="customButtonSortOrder" className="text-xs font-bold">Порядок</Label>
                  <Input
                    id="customButtonSortOrder"
                    type="number"
                    min="0"
                    value={customButtonSortOrder}
                    onChange={(e) => setCustomButtonSortOrder(e.target.value)}
                    className="h-10 text-center"
                  />
                </div>
                <Button type="button" onClick={handleAddCustomButton} disabled={createCustomButton.isPending} className="h-10 px-6 font-bold w-full md:w-auto">
                  {createCustomButton.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                  Додати
                </Button>
              </div>
            </div>

            <div className="space-y-3">
              <h3 className="font-bold text-sm uppercase tracking-wider text-muted-foreground">Існуючі кнопки</h3>
              {customButtons.length > 0 ? (
                <div className="space-y-3">
                  {customButtons.map((button) => (
                    <div key={button.id} className="flex items-start justify-between gap-4 rounded-xl border border-border/50 bg-background/50 p-4 shadow-sm group hover:border-primary/30 transition-colors">
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-3 mb-1">
                          <span className="font-bold text-foreground">{button.label}</span>
                          <span className="text-[10px] font-mono font-bold bg-muted px-2 py-0.5 rounded text-muted-foreground uppercase tracking-widest">Порядок: {button.sortOrder}</span>
                        </div>
                        <p className="text-sm text-muted-foreground whitespace-pre-wrap break-words">{button.response}</p>
                      </div>
                      <Button
                        type="button"
                        variant="ghost"
                        size="icon"
                        className="shrink-0 text-destructive opacity-50 group-hover:opacity-100 hover:bg-destructive/10 hover:text-destructive transition-all"
                        onClick={() => handleDeleteCustomButton(button.id)}
                        disabled={deleteCustomButton.isPending}
                        title="Видалити кнопку"
                      >
                        <Trash2 className="h-5 w-5" />
                      </Button>
                    </div>
                  ))}
                </div>
              ) : (
                <div className="text-center py-8 border border-dashed border-border/50 rounded-xl">
                  <p className="text-sm font-medium text-muted-foreground">Кастомних кнопок ще немає.</p>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      </form>
    </div>
  );
}

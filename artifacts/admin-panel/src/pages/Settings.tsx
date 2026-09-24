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
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, Save, Info, Trash2, Plus, CreditCard, Star, MessageSquare, LayoutGrid } from "lucide-react";
import { currentBotLabel } from "@/lib/bot-context";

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
          toast.success("Настройки сохранены");
          queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
        },
        onError: () => {
          toast.error("Ошибка при сохранении настроек");
        },
      }
    );
  };

  const handleAddCustomButton = (e: React.FormEvent) => {
    e.preventDefault();
    if (!customButtonLabel.trim() || !customButtonResponse.trim()) {
      toast.error("Укажите название кнопки и ответ");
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
          toast.success("Кнопка добавлена");
          queryClient.invalidateQueries({ queryKey: getListCustomButtonsQueryKey() });
        },
        onError: () => toast.error("Не удалось добавить кнопку"),
      },
    );
  };

  const handleDeleteCustomButton = (id: number) => {
    deleteCustomButton.mutate(
      { id },
      {
        onSuccess: () => {
          toast.success("Кнопка удалена");
          queryClient.invalidateQueries({ queryKey: getListCustomButtonsQueryKey() });
        },
        onError: () => toast.error("Не удалось удалить кнопку"),
      },
    );
  };

  if (isLoading) {
    return (
      <div className="flex flex-col items-center justify-center min-h-[400px] space-y-4">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
        <p className="font-mono text-sm uppercase tracking-widest text-muted-foreground animate-pulse">Загрузка конфигурации...</p>
      </div>
    );
  }

  return (
    <div className="space-y-10 max-w-5xl mx-auto">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-6 sticky top-16 z-30 glass-header py-4 -mx-4 px-4 sm:static sm:bg-transparent sm:backdrop-blur-none sm:border-none sm:p-0 sm:m-0">
        <div className="space-y-2">
          <h1 className="text-3xl sm:text-5xl font-bold tracking-tight text-white">Настройки</h1>
          <p className="text-muted-foreground font-medium text-sm sm:text-base tracking-wide">Глобальные параметры и реквизиты {currentBotLabel()}.</p>
        </div>
        <Button onClick={handleSubmit} size="lg" disabled={updateSettings.isPending} className="w-full sm:w-auto font-bold bg-primary text-primary-foreground hover:bg-primary/90 h-12 px-8">
          {updateSettings.isPending ? (
            <Loader2 className="h-4 w-4 mr-2 animate-spin" />
          ) : (
            <Save className="h-4 w-4 mr-2" />
          )}
          Сохранить изменения
        </Button>
      </div>

      <form onSubmit={handleSubmit} className="space-y-8">
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-8">
          <div className="space-y-8">
            {/* Rates */}
            <div className="glass-panel rounded-2xl overflow-hidden">
              <div className="border-b border-white/[0.06] p-5 flex items-center gap-3">
                <Star className="h-5 w-5 text-primary" />
                <h2 className="text-lg font-bold text-white">Курсы и Тарифы</h2>
              </div>
              <div className="p-6 grid grid-cols-2 gap-6">
                <div className="space-y-3">
                  <Label htmlFor="starsRate" className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Курс продажи (грн)</Label>
                  <div className="relative">
                    <Input
                      id="starsRate"
                      name="starsRate"
                      type="number"
                      step="0.01"
                      value={formData.starsRate}
                      onChange={handleChange}
                      required
                      className="h-12 text-lg font-mono bg-black/40 border-white/10 text-white focus-visible:ring-primary"
                    />
                    <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-muted-foreground font-mono">₴</div>
                  </div>
                </div>
                <div className="space-y-3">
                  <Label htmlFor="sellRate" className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Курс скупки (грн)</Label>
                  <div className="relative">
                    <Input
                      id="sellRate"
                      name="sellRate"
                      type="number"
                      step="0.01"
                      value={formData.sellRate}
                      onChange={handleChange}
                      required
                      className="h-12 text-lg font-mono bg-black/40 border-white/10 text-white focus-visible:ring-primary"
                    />
                    <div className="absolute inset-y-0 right-4 flex items-center pointer-events-none text-muted-foreground font-mono">₴</div>
                  </div>
                </div>
              </div>
            </div>

            {/* Premium */}
            <div className="glass-panel rounded-2xl overflow-hidden">
              <div className="border-b border-white/[0.06] p-5 flex items-center gap-3">
                <Star className="h-5 w-5 text-purple-400" />
                <h2 className="text-lg font-bold text-white">Telegram Premium</h2>
              </div>
              <div className="p-6 grid grid-cols-2 sm:grid-cols-4 gap-4">
                {[
                  { id: "1", label: "1 мес." },
                  { id: "3", label: "3 мес." },
                  { id: "6", label: "6 мес." },
                  { id: "12", label: "12 мес." }
                ].map((term) => (
                  <div key={term.id} className="space-y-2">
                    <Label htmlFor={`premiumPrice${term.id}`} className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">{term.label}</Label>
                    <Input
                      id={`premiumPrice${term.id}`}
                      name={`premiumPrice${term.id}`}
                      type="number"
                      step="1"
                      min="0"
                      value={(formData as any)[`premiumPrice${term.id}`]}
                      onChange={handleChange}
                      placeholder="0"
                      className="h-10 font-mono bg-black/40 border-white/10 text-white text-center focus-visible:ring-primary"
                    />
                  </div>
                ))}
              </div>
            </div>

            {/* Review Channel */}
            <div className="glass-panel rounded-2xl overflow-hidden">
              <div className="border-b border-white/[0.06] p-5 flex items-center gap-3">
                <MessageSquare className="h-5 w-5 text-blue-400" />
                <h2 className="text-lg font-bold text-white">Канал отзывов</h2>
              </div>
              <div className="p-6 space-y-6">
                <div className="space-y-3">
                  <Label htmlFor="reviewChannelId" className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">ID канала или @username</Label>
                  <Input
                    id="reviewChannelId"
                    name="reviewChannelId"
                    value={formData.reviewChannelId}
                    onChange={handleChange}
                    placeholder="@myreviews или -100..."
                    className="h-12 font-mono bg-black/40 border-white/10 text-white focus-visible:ring-primary"
                  />
                </div>
                <div className="flex items-start gap-3 rounded-xl border border-white/10 bg-white/5 p-4 text-xs text-muted-foreground">
                  <Info className="h-4 w-4 mt-0.5 shrink-0" />
                  <p>Бот должен быть администратором канала с правом на публикацию сообщений.</p>
                </div>
              </div>
            </div>
          </div>

          <div className="space-y-8">
            {/* Payment Requisites */}
            <div className="glass-panel rounded-2xl overflow-hidden">
              <div className="border-b border-white/[0.06] p-5 flex items-center gap-3">
                <CreditCard className="h-5 w-5 text-success" />
                <h2 className="text-lg font-bold text-white">Реквизиты для оплаты</h2>
              </div>
              <div className="p-6 space-y-5">
                <div className="space-y-2">
                  <Label htmlFor="privatCard" className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">ПриватБанк</Label>
                  <Input
                    id="privatCard"
                    name="privatCard"
                    value={formData.privatCard}
                    onChange={handleChange}
                    className="h-11 font-mono tracking-widest bg-black/40 border-white/10 text-white focus-visible:ring-primary"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="monoCard" className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">МоноБанк</Label>
                  <Input
                    id="monoCard"
                    name="monoCard"
                    value={formData.monoCard}
                    onChange={handleChange}
                    className="h-11 font-mono tracking-widest bg-black/40 border-white/10 text-white focus-visible:ring-primary"
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="abankCard" className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">А-Банк</Label>
                  <Input
                    id="abankCard"
                    name="abankCard"
                    value={formData.abankCard}
                    onChange={handleChange}
                    className="h-11 font-mono tracking-widest bg-black/40 border-white/10 text-white focus-visible:ring-primary"
                    placeholder="Оставьте пустым для скрытия"
                  />
                </div>
                <div className="pt-4 border-t border-white/[0.06] space-y-2">
                  <Label htmlFor="paymentRecipient" className="text-[10px] font-bold uppercase tracking-widest text-muted-foreground">Получатель (ФИО)</Label>
                  <Input
                    id="paymentRecipient"
                    name="paymentRecipient"
                    value={formData.paymentRecipient}
                    onChange={handleChange}
                    className="h-11 bg-black/40 border-white/10 text-white focus-visible:ring-primary"
                  />
                </div>
              </div>
            </div>

            {/* Custom Buttons */}
            <div className="glass-panel rounded-2xl overflow-hidden">
              <div className="border-b border-white/[0.06] p-5 flex items-center gap-3">
                <LayoutGrid className="h-5 w-5 text-pink-400" />
                <h2 className="text-lg font-bold text-white">Доп. кнопки бота</h2>
              </div>
              <div className="p-6 space-y-6">
                <div className="bg-white/5 rounded-xl p-4 border border-white/10 space-y-4">
                  <h3 className="font-bold text-[10px] uppercase tracking-widest text-muted-foreground">Новая кнопка</h3>
                  <div className="grid gap-3">
                    <Input
                      value={customButtonLabel}
                      onChange={(e) => setCustomButtonLabel(e.target.value)}
                      placeholder="Название кнопки"
                      className="h-10 bg-black/40 border-white/10 text-white"
                    />
                    <Input
                      value={customButtonResponse}
                      onChange={(e) => setCustomButtonResponse(e.target.value)}
                      placeholder="Ответ бота..."
                      className="h-10 bg-black/40 border-white/10 text-white"
                    />
                    <div className="flex gap-3">
                      <Input
                        type="number"
                        min="0"
                        value={customButtonSortOrder}
                        onChange={(e) => setCustomButtonSortOrder(e.target.value)}
                        className="h-10 w-24 text-center bg-black/40 border-white/10 text-white"
                        placeholder="Порядок"
                      />
                      <Button type="button" onClick={handleAddCustomButton} disabled={createCustomButton.isPending} className="flex-1 h-10 bg-white/10 hover:bg-white/20 text-white border-none">
                        {createCustomButton.isPending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4 mr-2" />}
                        Добавить
                      </Button>
                    </div>
                  </div>
                </div>

                <div className="space-y-2">
                  {customButtons.length > 0 ? (
                    customButtons.map((button) => (
                      <div key={button.id} className="flex items-start justify-between gap-4 rounded-xl border border-white/10 bg-black/20 p-3 group hover:border-white/20 transition-colors">
                        <div className="min-w-0">
                          <div className="flex items-center gap-2 mb-1">
                            <span className="font-bold text-sm text-white">{button.label}</span>
                            <span className="text-[8px] font-mono bg-white/10 px-1.5 py-0.5 rounded text-muted-foreground uppercase tracking-widest">Sort: {button.sortOrder}</span>
                          </div>
                          <p className="text-xs text-muted-foreground truncate">{button.response}</p>
                        </div>
                        <Button
                          type="button"
                          variant="ghost"
                          size="icon"
                          className="h-7 w-7 text-muted-foreground hover:bg-destructive/20 hover:text-destructive shrink-0"
                          onClick={() => handleDeleteCustomButton(button.id)}
                          disabled={deleteCustomButton.isPending}
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </Button>
                      </div>
                    ))
                  ) : (
                    <div className="text-center py-6 text-xs text-muted-foreground">
                      Нет дополнительных кнопок.
                    </div>
                  )}
                </div>
              </div>
            </div>
          </div>
        </div>
      </form>
    </div>
  );
}
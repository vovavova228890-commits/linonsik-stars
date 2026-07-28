import React, { useEffect, useState, useRef } from "react";
import { useGetSettings, useUpdateSettings, getGetSettingsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, Save, Info } from "lucide-react";

export default function Settings() {
  const queryClient = useQueryClient();
  const { data: settings, isLoading } = useGetSettings();
  const updateSettings = useUpdateSettings();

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

  if (isLoading) {
    return (
      <div className="flex items-center justify-center h-64">
        <Loader2 className="h-8 w-8 animate-spin text-primary" />
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-4xl mx-auto">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">Налаштування</h1>
        <p className="text-muted-foreground mt-1">Глобальні параметри бота та реквізити.</p>
      </div>

      <form onSubmit={handleSubmit} className="space-y-6">
        {/* Rates */}
        <Card>
          <CardHeader>
            <CardTitle>Курси та Тарифи</CardTitle>
            <CardDescription>Встановіть курс продажу та купівлі зірок (в грн за одиницю).</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-2">
                <Label htmlFor="starsRate">Курс продажу (для клієнта) грн/⭐</Label>
                <Input
                  id="starsRate"
                  name="starsRate"
                  type="number"
                  step="0.01"
                  value={formData.starsRate}
                  onChange={handleChange}
                  required
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="sellRate">Курс скупки (від клієнта) грн/⭐</Label>
                <Input
                  id="sellRate"
                  name="sellRate"
                  type="number"
                  step="0.01"
                  value={formData.sellRate}
                  onChange={handleChange}
                  required
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Payment cards */}
        <Card>
          <CardHeader>
            <CardTitle>Реквізити для оплати</CardTitle>
            <CardDescription>Картки, які будуть показані користувачам при оформленні замовлення.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="privatCard">🍎 ПриватБанк (Номер картки)</Label>
              <Input
                id="privatCard"
                name="privatCard"
                value={formData.privatCard}
                onChange={handleChange}
                className="font-mono"
                placeholder="4149 6090 0000 0000"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="monoCard">🐱 МоноБанк (Номер картки)</Label>
              <Input
                id="monoCard"
                name="monoCard"
                value={formData.monoCard}
                onChange={handleChange}
                className="font-mono"
                placeholder="5375 4141 0000 0000"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="abankCard">🏦 АБанк (Номер картки)</Label>
              <Input
                id="abankCard"
                name="abankCard"
                value={formData.abankCard}
                onChange={handleChange}
                className="font-mono"
                placeholder="Залиште порожнім, щоб приховати кнопку"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentRecipient">Отримувач (ПІБ)</Label>
              <Input
                id="paymentRecipient"
                name="paymentRecipient"
                value={formData.paymentRecipient}
                onChange={handleChange}
                placeholder="Іваненко Іван Іванович"
              />
            </div>
          </CardContent>
        </Card>

        {/* Premium prices */}
        <Card>
          <CardHeader>
            <CardTitle>💎 Ціни Telegram Premium</CardTitle>
            <CardDescription>Вкажіть ціну у гривнях для кожного терміну підписки. Значення 0 = не показувати.</CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
              <div className="space-y-2">
                <Label htmlFor="premiumPrice1">1 місяць (грн)</Label>
                <Input
                  id="premiumPrice1"
                  name="premiumPrice1"
                  type="number"
                  step="1"
                  min="0"
                  value={formData.premiumPrice1}
                  onChange={handleChange}
                  placeholder="0"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="premiumPrice3">3 місяці (грн)</Label>
                <Input
                  id="premiumPrice3"
                  name="premiumPrice3"
                  type="number"
                  step="1"
                  min="0"
                  value={formData.premiumPrice3}
                  onChange={handleChange}
                  placeholder="0"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="premiumPrice6">6 місяців (грн)</Label>
                <Input
                  id="premiumPrice6"
                  name="premiumPrice6"
                  type="number"
                  step="1"
                  min="0"
                  value={formData.premiumPrice6}
                  onChange={handleChange}
                  placeholder="0"
                />
              </div>
              <div className="space-y-2">
                <Label htmlFor="premiumPrice12">12 місяців (грн)</Label>
                <Input
                  id="premiumPrice12"
                  name="premiumPrice12"
                  type="number"
                  step="1"
                  min="0"
                  value={formData.premiumPrice12}
                  onChange={handleChange}
                  placeholder="0"
                />
              </div>
            </div>
          </CardContent>
        </Card>

        {/* Review channel */}
        <Card>
          <CardHeader>
            <CardTitle>📢 Канал відгуків</CardTitle>
            <CardDescription>
              Бот публікуватиме відгуки користувачів у цей канал автоматично.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="reviewChannelId">Username або ID каналу</Label>
              <Input
                id="reviewChannelId"
                name="reviewChannelId"
                value={formData.reviewChannelId}
                onChange={handleChange}
                placeholder="@myreviews або -1001234567890"
                className="font-mono"
              />
            </div>
            <div className="flex items-start gap-2 rounded-lg border border-amber-500/30 bg-amber-500/10 px-4 py-3 text-sm text-amber-300">
              <Info className="h-4 w-4 mt-0.5 shrink-0" />
              <div className="space-y-1">
                <p className="font-semibold">Як налаштувати:</p>
                <ol className="list-decimal list-inside space-y-1 text-amber-300/80">
                  <li>Додайте бота до каналу як учасника</li>
                  <li>Зробіть бота адміністратором каналу</li>
                  <li>Дозвольте боту <strong>«Публікувати повідомлення»</strong></li>
                  <li>Вкажіть <code className="font-mono bg-black/30 px-1 rounded">@username</code> каналу вище і збережіть</li>
                </ol>
              </div>
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={updateSettings.isPending}>
            {updateSettings.isPending ? (
              <Loader2 className="h-4 w-4 mr-2 animate-spin" />
            ) : (
              <Save className="h-4 w-4 mr-2" />
            )}
            Зберегти налаштування
          </Button>
        </div>
      </form>
    </div>
  );
}

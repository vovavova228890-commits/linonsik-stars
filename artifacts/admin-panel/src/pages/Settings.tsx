import React, { useEffect, useState, useRef } from "react";
import { useGetSettings, useUpdateSettings, getGetSettingsQueryKey } from "@workspace/api-client-react";
import { useQueryClient } from "@tanstack/react-query";
import { Card, CardContent, CardHeader, CardTitle, CardDescription } from "@/components/ui/card";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { toast } from "sonner";
import { Loader2, Save } from "lucide-react";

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
    reviewLink: "",
  });

  const initialized = useRef(false);

  useEffect(() => {
    if (settings && !initialized.current) {
      setFormData({
        starsRate: settings.starsRate.toString(),
        sellRate: settings.sellRate.toString(),
        privatCard: settings.privatCard,
        monoCard: settings.monoCard,
        paymentRecipient: settings.paymentRecipient,
        reviewLink: settings.reviewLink,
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
    
    updateSettings.mutate({
      data: {
        starsRate: parseFloat(formData.starsRate),
        sellRate: parseFloat(formData.sellRate),
        privatCard: formData.privatCard,
        monoCard: formData.monoCard,
        paymentRecipient: formData.paymentRecipient,
        reviewLink: formData.reviewLink,
      }
    }, {
      onSuccess: () => {
        toast.success("Налаштування збережено");
        queryClient.invalidateQueries({ queryKey: getGetSettingsQueryKey() });
      },
      onError: () => {
        toast.error("Помилка при збереженні налаштувань");
      }
    });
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
                required 
                className="font-mono"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="monoCard">🐱 МоноБанк (Номер картки)</Label>
              <Input 
                id="monoCard" 
                name="monoCard" 
                value={formData.monoCard} 
                onChange={handleChange} 
                required 
                className="font-mono"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="paymentRecipient">Отримувач (ПІБ)</Label>
              <Input 
                id="paymentRecipient" 
                name="paymentRecipient" 
                value={formData.paymentRecipient} 
                onChange={handleChange} 
                required 
              />
            </div>
          </CardContent>
        </Card>

        <Card>
          <CardHeader>
            <CardTitle>Додатково</CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            <div className="space-y-2">
              <Label htmlFor="reviewLink">Посилання на відгуки (Канал/Група)</Label>
              <Input 
                id="reviewLink" 
                name="reviewLink" 
                value={formData.reviewLink} 
                onChange={handleChange} 
              />
            </div>
          </CardContent>
        </Card>

        <div className="flex justify-end">
          <Button type="submit" size="lg" disabled={updateSettings.isPending}>
            {updateSettings.isPending ? <Loader2 className="h-4 w-4 mr-2 animate-spin" /> : <Save className="h-4 w-4 mr-2" />}
            Зберегти налаштування
          </Button>
        </div>
      </form>
    </div>
  );
}

"""URL routes for the WeatherNow weather application."""

from django.urls import path

from . import views

app_name = 'weather'

urlpatterns = [
    path('', views.index, name='index'),
    path('api/search/', views.api_search, name='api_search'),
    path('api/reverse-geocode/', views.api_reverse_geocode, name='api_reverse_geocode'),
    path('api/weather/', views.api_weather, name='api_weather'),
    path('api/current/', views.api_current, name='api_current'),
    path('api/hourly/', views.api_hourly, name='api_hourly'),
    path('api/forecast/', views.api_forecast, name='api_forecast'),
]

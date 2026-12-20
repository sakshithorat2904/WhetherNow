const weatherForm = document.getElementById("weather-form");
const cityInput = document.getElementById("city");
const cityName = document.getElementById("city-name");

weatherForm.addEventListener("submit", function(event) {
    event.preventDefault();

    const city = cityInput.value.trim();

    if (city === "") {
        alert("Please enter a city name!");
        return;
    }

    cityName.textContent = city;
    cityInput.value = "";
});